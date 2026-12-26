import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { buildGoogleAuthUrl, isGoogleOAuthConfigured } from "@/lib/gmail";
import { withAuth } from "@/lib/session";
import type { PartnerRole } from "@/lib/types";

export const GET = withAuth(async (request: Request) => {
  const url = new URL(request.url);
  const roleParam = url.searchParams.get("role");
  const role: PartnerRole =
    roleParam === "partner_b" ? "partner_b" : "partner_a";

  if (!isGoogleOAuthConfigured()) {
    return NextResponse.json(
      {
        configured: false,
        message:
          "Google OAuth credentials are not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local (see README.md), or continue exploring in Demo Mode.",
      },
      { status: 501 }
    );
  }

  const state = crypto.randomBytes(16).toString("hex");
  const authUrl = buildGoogleAuthUrl(role, state, url.origin);

  const response = NextResponse.redirect(authUrl);
  response.cookies.set("hearth_oauth_state", `${role}:${state}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: url.protocol === "https:",
    maxAge: 600,
    path: "/",
  });
  return response;
});
