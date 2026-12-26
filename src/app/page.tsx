import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { HearthApp } from "@/components/HearthApp";
import { loadWorkspace } from "@/lib/db";
import {
  isAuthConfigured,
  isAuthEnforced,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  let signedInEmail: string | null = null;
  if (isAuthEnforced()) {
    if (!isAuthConfigured()) {
      redirect("/login?error=misconfigured");
    }
    const cookieStore = await cookies();
    const session = await verifySessionToken(
      cookieStore.get(SESSION_COOKIE_NAME)?.value
    );
    if (!session) {
      redirect("/login");
    }
    signedInEmail = session.email;
  }

  const [workspace, params] = await Promise.all([loadWorkspace(), searchParams]);
  const tab = typeof params.tab === "string" ? params.tab : undefined;
  const connected =
    typeof params.connected === "string" ? params.connected : undefined;
  const oauthError =
    typeof params.oauth_error === "string" ? params.oauth_error : undefined;

  const initialNotice = connected
    ? `Google account connected for ${connected === "partner_b" ? workspace.household.partnerBName : workspace.household.partnerAName}!`
    : oauthError
      ? `Google sign-in did not complete (${oauthError}).`
      : null;

  return (
    <HearthApp
      initialWorkspace={workspace}
      initialTab={tab}
      initialNotice={initialNotice}
      signedInEmail={signedInEmail}
    />
  );
}
