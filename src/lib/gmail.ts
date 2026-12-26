import { decryptSecret, encryptSecret } from "./crypto";
import { ensureDbInitialized, getDb } from "./db";
import type { RawEmailInput } from "./triage";
import type { PartnerRole } from "./types";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GMAIL_API_BASE = "https://gmail.googleapis.com/gmail/v1/users/me";

export function isGoogleOAuthConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
}

export function getGoogleRedirectUri(origin: string): string {
  return (
    process.env.GOOGLE_REDIRECT_URI || `${origin}/api/auth/google/callback`
  );
}

export function buildGoogleAuthUrl(
  role: PartnerRole,
  state: string,
  origin: string
): string {
  const clientId = process.env.GOOGLE_CLIENT_ID || "";
  const redirectUri = getGoogleRedirectUri(origin);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent select_account",
    include_granted_scopes: "true",
    scope: [
      "https://www.googleapis.com/auth/gmail.readonly",
      "https://www.googleapis.com/auth/userinfo.email",
      "https://www.googleapis.com/auth/userinfo.profile",
    ].join(" "),
    state: `${role}:${state}`,
  });

  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

export interface GoogleTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  token_type: string;
  scope?: string;
}

export async function exchangeCodeForTokens(
  code: string,
  origin: string
): Promise<GoogleTokenResponse> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      redirect_uri: getGoogleRedirectUri(origin),
      grant_type: "authorization_code",
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google token exchange failed: ${errText}`);
  }
  return (await res.json()) as GoogleTokenResponse;
}

export async function fetchGoogleProfile(accessToken: string): Promise<{
  email: string;
  name: string;
}> {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error("Failed to fetch Google user profile");
  }
  const data = (await res.json()) as { email?: string; name?: string };
  return {
    email: data.email || "",
    name: data.name || data.email?.split("@")[0] || "Partner",
  };
}

async function refreshAccessToken(refreshToken: string): Promise<{
  accessToken: string;
  expiresAt: string;
}> {
  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.GOOGLE_CLIENT_ID || "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
      grant_type: "refresh_token",
    }),
  });

  if (!res.ok) {
    throw new Error("Failed to refresh Gmail access token");
  }
  const data = (await res.json()) as GoogleTokenResponse;
  return {
    accessToken: data.access_token,
    expiresAt: new Date(Date.now() + (data.expires_in - 60) * 1000).toISOString(),
  };
}

function decodeBase64Url(input: string): string {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  return Buffer.from(normalized, "base64").toString("utf8");
}

function extractBodyText(payload: Record<string, unknown> | undefined): string {
  if (!payload) return "";
  const body = payload.body as { data?: string } | undefined;
  const mimeType = String(payload.mimeType || "");
  if (mimeType === "text/plain" && body?.data) {
    return decodeBase64Url(body.data);
  }
  const parts = payload.parts as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(parts)) {
    for (const part of parts) {
      if (part.mimeType === "text/plain") {
        const partBody = part.body as { data?: string } | undefined;
        if (partBody?.data) return decodeBase64Url(partBody.data);
      }
    }
    for (const part of parts) {
      const nested = extractBodyText(part);
      if (nested) return nested;
    }
  }
  if (body?.data) {
    return decodeBase64Url(body.data).replace(/<[^>]+>/g, " ");
  }
  return "";
}

function parseFromHeader(raw: string): { name: string; email: string } {
  const match = raw.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    return {
      name: match[1].replace(/^["']|["']$/g, "").trim() || match[2],
      email: match[2].trim(),
    };
  }
  return { name: raw.trim() || "Unknown Sender", email: raw.trim() };
}

export async function fetchLiveGmailMessagesForRole(
  role: PartnerRole
): Promise<RawEmailInput[]> {
  await ensureDbInitialized();
  const db = getDb();
  const res = await db.execute({
    sql: "SELECT * FROM connected_accounts WHERE role = ? AND status = 'connected'",
    args: [role],
  });
  if (res.rows.length === 0) return [];

  const row = res.rows[0];
  if (!row.access_token_enc) return [];

  let accessToken = decryptSecret(String(row.access_token_enc));
  const expiresAt = row.token_expires_at ? Date.parse(String(row.token_expires_at)) : 0;

  if (expiresAt && Date.now() >= expiresAt && row.refresh_token_enc) {
    const refreshToken = decryptSecret(String(row.refresh_token_enc));
    const refreshed = await refreshAccessToken(refreshToken);
    accessToken = refreshed.accessToken;
    await db.execute({
      sql: "UPDATE connected_accounts SET access_token_enc = ?, token_expires_at = ? WHERE role = ?",
      args: [encryptSecret(accessToken), refreshed.expiresAt, role],
    });
  }

  const labelFilter = String(row.sync_label_filter || "").trim();
  const query = labelFilter
    ? `label:${labelFilter} newer_than:14d`
    : "newer_than:14d -category:promotions -category:social";

  const listRes = await fetch(
    `${GMAIL_API_BASE}/messages?maxResults=12&q=${encodeURIComponent(query)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    throw new Error(`Gmail list failed with status ${listRes.status}`);
  }
  const listData = (await listRes.json()) as {
    messages?: Array<{ id: string }>;
  };
  const messageIds = listData.messages || [];

  const results: RawEmailInput[] = [];
  for (const item of messageIds.slice(0, 8)) {
    const msgRes = await fetch(
      `${GMAIL_API_BASE}/messages/${encodeURIComponent(item.id)}?format=full`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!msgRes.ok) continue;
    const msg = (await msgRes.json()) as {
      id: string;
      snippet?: string;
      internalDate?: string;
      payload?: Record<string, unknown>;
    };
    const headers = (msg.payload?.headers || []) as Array<{
      name: string;
      value: string;
    }>;
    const getHeader = (name: string) =>
      headers.find((h) => h.name.toLowerCase() === name.toLowerCase())?.value ||
      "";

    const from = parseFromHeader(getHeader("From"));
    const subject = getHeader("Subject") || "(No subject)";
    const body = extractBodyText(msg.payload) || msg.snippet || "";
    const receivedAt = msg.internalDate
      ? new Date(Number(msg.internalDate)).toISOString()
      : new Date().toISOString();

    results.push({
      gmailMessageId: `${role}_${msg.id}`,
      accountRole: role,
      accountEmail: String(row.email),
      senderName: from.name,
      senderEmail: from.email,
      subject,
      body: body.slice(0, 4000),
      receivedAt,
    });
  }

  return results;
}
