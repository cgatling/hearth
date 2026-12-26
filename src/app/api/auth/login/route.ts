import crypto from "node:crypto";
import { NextResponse } from "next/server";
import {
  getLoginRedirectUri,
  isAuthConfigured,
  LOGIN_STATE_COOKIE_NAME,
  sanitizeNextPath,
} from "@/lib/session";

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";

export async function GET(request: Request) {
  const url = new URL(request.url);

  if (!isAuthConfigured()) {
    return NextResponse.redirect(
      `${url.origin}/login?error=misconfigured`
    );
  }

  const nextPath = sanitizeNextPath(url.searchParams.get("next"));
  const state = crypto.randomBytes(16).toString("hex");
  const encodedNext = Buffer.from(nextPath, "utf8").toString("base64url");
  const statePayload = `${state}.${encodedNext}`;

  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID || "",
    redirect_uri: getLoginRedirectUri(url.origin),
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    state: statePayload,
  });

  const response = NextResponse.redirect(
    `${GOOGLE_AUTH_URL}?${params.toString()}`
  );
  response.cookies.set(LOGIN_STATE_COOKIE_NAME, statePayload, {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: 600,
    path: "/",
  });
  return response;
}
