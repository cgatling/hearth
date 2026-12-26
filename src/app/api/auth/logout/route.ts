import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/lib/session";

function clearSessionAndRedirect(request: Request) {
  const url = new URL(request.url);
  const response = NextResponse.redirect(`${url.origin}/login`, { status: 303 });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}

export async function POST(request: Request) {
  return clearSessionAndRedirect(request);
}

export async function GET(request: Request) {
  return clearSessionAndRedirect(request);
}
