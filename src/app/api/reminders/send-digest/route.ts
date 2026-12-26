import { NextResponse } from "next/server";
import { loadWorkspace } from "@/lib/db";
import { sendHouseholdDigest } from "@/lib/digest";
import { withAuth } from "@/lib/session";

export const POST = withAuth(async () => {
  try {
    const { log, preview } = await sendHouseholdDigest();
    const workspace = await loadWorkspace();
    return NextResponse.json({
      log,
      preview,
      workspace,
      message:
        log.deliveryMode === "resend"
          ? `Digest email sent to ${log.recipients.join(" & ")}.`
          : `Digest preview recorded for ${log.recipients.join(" & ")} (add RESEND_API_KEY in .env.local to send live emails).`,
    });
  } catch (err) {
    console.error("POST /api/reminders/send-digest failed:", err);
    return NextResponse.json(
      { error: "Failed to send household digest" },
      { status: 500 }
    );
  }
});
