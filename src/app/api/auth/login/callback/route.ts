import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  createSessionToken,
  getLoginRedirectUri,
  isAuthConfigured,
  isEmailAllowed,
  LOGIN_STATE_COOKIE_NAME,
  sanitizeNextPath,
  SESSION_COOKIE_NAME,
  SESSION_TTL_SECONDS,
} from "@/lib/session";

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const GOOGLE_USERINFO_URL = "https://openidconnect.googleapis.com/v1/userinfo";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (!isAuthConfigured()) {
    return NextResponse.redirect(`${url.origin}/login?error=misconfigured`);
  }

  if (error) {
    return NextResponse.redirect(
      `${url.origin}/login?error=${encodeURIComponent(error)}`
    );
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get(LOGIN_STATE_COOKIE_NAME)?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(`${url.origin}/login?error=invalid_state`);
  }

  const dotIdx = state.indexOf(".");
  let nextPath = "/";
  if (dotIdx !== -1) {
    try {
      const decoded = Buffer.from(state.slice(dotIdx + 1), "base64url").toString(
        "utf8"
      );
      nextPath = sanitizeNextPath(decoded);
    } catch {
      nextPath = "/";
    }
  }

  try {
    const tokenRes = await fetch(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID || "",
        client_secret: process.env.GOOGLE_CLIENT_SECRET || "",
        redirect_uri: getLoginRedirectUri(url.origin),
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      console.error("Login token exchange failed:", await tokenRes.text());
      return NextResponse.redirect(`${url.origin}/login?error=oauth_error`);
    }

    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) {
      return NextResponse.redirect(`${url.origin}/login?error=oauth_error`);
    }

    const profileRes = await fetch(GOOGLE_USERINFO_URL, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });

    if (!profileRes.ok) {
      return NextResponse.redirect(`${url.origin}/login?error=oauth_error`);
    }

    const profile = (await profileRes.json()) as {
      email?: string;
      email_verified?: boolean;
    };

    if (!profile.email || profile.email_verified !== true) {
      return NextResponse.redirect(`${url.origin}/login?error=unverified_email`);
    }

    if (!isEmailAllowed(profile.email)) {
      const res = NextResponse.redirect(
        `${url.origin}/login?error=unauthorized_email`
      );
      res.cookies.delete(LOGIN_STATE_COOKIE_NAME);
      return res;
    }

    const sessionToken = await createSessionToken(profile.email);
    const response = NextResponse.redirect(`${url.origin}${nextPath}`);
    response.cookies.delete(LOGIN_STATE_COOKIE_NAME);
    response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: url.protocol === "https:",
      maxAge: SESSION_TTL_SECONDS,
      path: "/",
    });
    return response;
  } catch (err) {
    console.error("GET /api/auth/login/callback failed:", err);
    return NextResponse.redirect(`${url.origin}/login?error=oauth_error`);
  }
}
