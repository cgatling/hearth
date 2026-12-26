import { NextResponse } from "next/server";

export const SESSION_COOKIE_NAME = "hearth_session";
export const LOGIN_STATE_COOKIE_NAME = "hearth_login_state";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

export interface SessionPayload {
  email: string;
  exp: number;
}

export function isProductionDeployment(): boolean {
  if (process.env.VERCEL === "1" || process.env.HEARTH_REQUIRE_AUTH === "true") {
    return true;
  }
  return (
    process.env.NODE_ENV === "production" &&
    process.env.HEARTH_DEMO_MODE !== "true"
  );
}

export function getAllowedEmails(): string[] {
  const raw = process.env.ALLOWED_EMAILS || "";
  return raw
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export function isAuthEnforced(): boolean {
  return isProductionDeployment() || getAllowedEmails().length > 0;
}

export function isAuthConfigured(): boolean {
  return Boolean(
    getAllowedEmails().length > 0 &&
      process.env.SESSION_SECRET &&
      process.env.GOOGLE_CLIENT_ID &&
      process.env.GOOGLE_CLIENT_SECRET
  );
}

export function isEmailAllowed(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return getAllowedEmails().includes(normalized);
}

function getSessionSecret(): string | null {
  if (process.env.SESSION_SECRET) {
    return process.env.SESSION_SECRET;
  }
  if (isProductionDeployment()) {
    return null;
  }
  return (
    process.env.TOKEN_ENCRYPTION_KEY ||
    "hearth-local-dev-session-secret-change-in-production"
  );
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  try {
    const padded = input
      .replace(/-/g, "+")
      .replace(/_/g, "/")
      .padEnd(Math.ceil(input.length / 4) * 4, "=");
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  return globalThis.crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
}

async function signPayload(payloadB64: string, secret: string): Promise<string> {
  const key = await importHmacKey(secret);
  const sig = await globalThis.crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(payloadB64)
  );
  return bytesToBase64Url(new Uint8Array(sig));
}

function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function createSessionToken(email: string): Promise<string> {
  const secret = getSessionSecret();
  if (!secret) {
    throw new Error("SESSION_SECRET is required in production.");
  }
  const payload: SessionPayload = {
    email: email.trim().toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  };
  const payloadB64 = bytesToBase64Url(
    new TextEncoder().encode(JSON.stringify(payload))
  );
  const sigB64 = await signPayload(payloadB64, secret);
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionPayload | null> {
  if (!token) return null;
  const secret = getSessionSecret();
  if (!secret) return null;

  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;
  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigB64 || sigB64.includes(".")) return null;

  const expectedSig = await signPayload(payloadB64, secret);
  if (!timingSafeEqualString(sigB64, expectedSig)) return null;

  const payloadBytes = base64UrlToBytes(payloadB64);
  if (!payloadBytes) return null;

  try {
    const parsed = JSON.parse(
      new TextDecoder().decode(payloadBytes)
    ) as Partial<SessionPayload>;
    if (typeof parsed.email !== "string" || typeof parsed.exp !== "number") {
      return null;
    }
    if (parsed.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (!isEmailAllowed(parsed.email)) {
      return null;
    }
    return { email: parsed.email, exp: parsed.exp };
  } catch {
    return null;
  }
}

export function getCookieValue(
  cookieHeader: string | null,
  name: string
): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return null;
}

export async function getSessionFromRequest(
  request: Request
): Promise<SessionPayload | null> {
  const token = getCookieValue(
    request.headers.get("cookie"),
    SESSION_COOKIE_NAME
  );
  return verifySessionToken(token);
}

export function sanitizeNextPath(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  if (raw.startsWith("/login") || raw.startsWith("/api/")) return "/";
  return raw;
}

export async function requireSession(
  request: Request
): Promise<
  | { ok: true; email: string | null }
  | { ok: false; response: NextResponse }
> {
  if (!isAuthEnforced()) {
    return { ok: true, email: null };
  }
  if (!isAuthConfigured()) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error:
            "Authentication is not configured. Set ALLOWED_EMAILS, SESSION_SECRET, GOOGLE_CLIENT_ID, and GOOGLE_CLIENT_SECRET.",
        },
        { status: 503 }
      ),
    };
  }
  const session = await getSessionFromRequest(request);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }
  return { ok: true, email: session.email };
}

export function getLoginRedirectUri(origin: string): string {
  return (
    process.env.GOOGLE_LOGIN_REDIRECT_URI || `${origin}/api/auth/login/callback`
  );
}

export interface AuthedSession {
  email: string | null;
}

export function withAuth<TContext = unknown>(
  handler: (
    request: Request,
    context: TContext,
    session: AuthedSession
  ) => Promise<Response> | Response
): (request: Request, context: TContext) => Promise<Response> {
  return async (request: Request, context: TContext) => {
    const auth = await requireSession(request);
    if (!auth.ok) return auth.response;
    return handler(request, context, { email: auth.email });
  };
}
