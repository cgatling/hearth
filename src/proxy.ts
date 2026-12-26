import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import authRoutes from "@/lib/auth-routes.json";
import {
  getSessionFromRequest,
  isAuthConfigured,
  isAuthEnforced,
} from "@/lib/session";

const { publicPaths: PUBLIC_PATHS, secretAuthPaths: SECRET_AUTH_PATHS } =
  authRoutes;

function matchesPath(pathname: string, list: string[]): boolean {
  return list.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (
    matchesPath(pathname, PUBLIC_PATHS) ||
    matchesPath(pathname, SECRET_AUTH_PATHS)
  ) {
    return NextResponse.next();
  }

  if (!isAuthEnforced()) {
    return NextResponse.next();
  }

  const isApi = pathname.startsWith("/api/");

  if (!isAuthConfigured()) {
    if (isApi) {
      return NextResponse.json(
        {
          error:
            "Authentication is not configured. Set ALLOWED_EMAILS, SESSION_SECRET, GOOGLE_CLIENT_ID, and GOOGLE_CLIENT_SECRET.",
        },
        { status: 503 }
      );
    }
    return NextResponse.redirect(
      new URL("/login?error=misconfigured", request.url)
    );
  }

  const session = await getSessionFromRequest(request);
  if (session) {
    return NextResponse.next();
  }

  if (isApi) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  if (pathname !== "/" || search) {
    loginUrl.searchParams.set("next", `${pathname}${search}`);
  }
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
