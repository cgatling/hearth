import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Home } from "lucide-react";
import {
  isAuthConfigured,
  isAuthEnforced,
  sanitizeNextPath,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session";

export const dynamic = "force-dynamic";

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized_email:
    "That Google account is not authorized to access this household.",
  unverified_email:
    "Your Google account email must be verified before signing in.",
  invalid_state:
    "Your sign-in session expired or did not match. Please try again.",
  oauth_error: "Google sign-in could not be completed. Please try again.",
  misconfigured:
    "Sign-in is not fully configured yet. Set ALLOWED_EMAILS, SESSION_SECRET, GOOGLE_CLIENT_ID, and GOOGLE_CLIENT_SECRET in your environment.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const enforced = isAuthEnforced();
  const configured = isAuthConfigured();

  if (!enforced) {
    redirect("/");
  }

  const cookieStore = await cookies();
  const existingSession = await verifySessionToken(
    cookieStore.get(SESSION_COOKIE_NAME)?.value
  );
  if (existingSession) {
    redirect("/");
  }

  const errorCode = typeof params.error === "string" ? params.error : null;
  const nextRaw = typeof params.next === "string" ? params.next : "/";
  const nextPath = sanitizeNextPath(nextRaw);
  const errorMessage = !configured
    ? ERROR_MESSAGES.misconfigured
    : errorCode
      ? ERROR_MESSAGES[errorCode] || ERROR_MESSAGES.oauth_error
      : null;

  const loginHref =
    nextPath && nextPath !== "/"
      ? `/api/auth/login?next=${encodeURIComponent(nextPath)}`
      : "/api/auth/login";

  return (
    <main
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        background: "var(--bg)",
      }}
    >
      <div
        className="card"
        style={{
          width: "100%",
          maxWidth: 420,
          padding: 32,
          textAlign: "center",
          display: "flex",
          flexDirection: "column",
          gap: 18,
          alignItems: "center",
        }}
      >
        <div
          style={{
            width: 48,
            height: 48,
            borderRadius: 14,
            background: "var(--accent-soft)",
            color: "var(--accent-ink)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Home size={24} />
        </div>

        <div>
          <h1
            style={{
              fontFamily: "var(--font-display), sans-serif",
              fontSize: 26,
              fontWeight: 700,
              margin: 0,
            }}
          >
            Hearth
          </h1>
          <p
            style={{
              margin: "6px 0 0",
              fontSize: 14,
              color: "var(--ink-secondary)",
            }}
          >
            Sign in with an approved household Google account to continue.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            style={{
              width: "100%",
              padding: "10px 14px",
              borderRadius: "var(--radius-sm)",
              background: "#fce8e6",
              color: "#a50e0e",
              fontSize: 13,
              lineHeight: 1.45,
              textAlign: "left",
            }}
          >
            {errorMessage}
          </div>
        )}

        <a
          href={configured ? loginHref : undefined}
          aria-disabled={!configured}
          className="btn btn-primary"
          style={{
            width: "100%",
            justifyContent: "center",
            padding: "11px 16px",
            textDecoration: "none",
            opacity: configured ? 1 : 0.55,
            pointerEvents: configured ? "auto" : "none",
          }}
        >
          Sign in with Google
        </a>

        <p style={{ margin: 0, fontSize: 12, color: "var(--ink-muted)" }}>
          Access is restricted to the household email allowlist.
        </p>
      </div>
    </main>
  );
}
