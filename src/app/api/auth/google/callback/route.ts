import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { encryptSecret } from "@/lib/crypto";
import { ensureDbInitialized, getDb } from "@/lib/db";
import { exchangeCodeForTokens, fetchGoogleProfile } from "@/lib/gmail";
import { withAuth } from "@/lib/session";
import type { PartnerRole } from "@/lib/types";

export const GET = withAuth(async (request: Request) => {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error) {
    return NextResponse.redirect(
      `${url.origin}/?tab=settings&oauth_error=${encodeURIComponent(error)}`
    );
  }

  const cookieStore = await cookies();
  const savedState = cookieStore.get("hearth_oauth_state")?.value;

  if (!code || !state || !savedState || state !== savedState) {
    return NextResponse.redirect(
      `${url.origin}/?tab=settings&oauth_error=invalid_state`
    );
  }

  const [roleRaw] = state.split(":");
  const role: PartnerRole =
    roleRaw === "partner_b" ? "partner_b" : "partner_a";

  try {
    await ensureDbInitialized();
    const tokens = await exchangeCodeForTokens(code, url.origin);
    const profile = await fetchGoogleProfile(tokens.access_token);
    const expiresAt = new Date(
      Date.now() + (tokens.expires_in - 60) * 1000
    ).toISOString();

    const db = getDb();
    await db.batch(
      [
        {
          sql: `UPDATE connected_accounts SET
            email = ?, display_name = ?, status = 'connected',
            access_token_enc = ?, refresh_token_enc = COALESCE(?, refresh_token_enc),
            token_expires_at = ?
            WHERE role = ?`,
          args: [
            profile.email,
            profile.name,
            encryptSecret(tokens.access_token),
            tokens.refresh_token ? encryptSecret(tokens.refresh_token) : null,
            expiresAt,
            role,
          ],
        },
        {
          sql:
            role === "partner_a"
              ? "UPDATE households SET partner_a_email = ?, demo_mode = 0 WHERE id = 'default'"
              : "UPDATE households SET partner_b_email = ?, demo_mode = 0 WHERE id = 'default'",
          args: [profile.email],
        },
      ],
      "write"
    );

    const response = NextResponse.redirect(
      `${url.origin}/?tab=settings&connected=${encodeURIComponent(role)}`
    );
    response.cookies.delete("hearth_oauth_state");
    return response;
  } catch (err) {
    console.error("Google OAuth callback error:", err);
    return NextResponse.redirect(
      `${url.origin}/?tab=settings&oauth_error=token_exchange_failed`
    );
  }
});
