import { NextResponse } from "next/server";
import { runBackgroundSync } from "@/lib/sync-engine";

// Google Cloud Pub/Sub push webhook receiver for Gmail users.watch()
export async function POST(request: Request) {
  try {
    const webhookToken = process.env.GMAIL_WEBHOOK_TOKEN;
    if (webhookToken) {
      const url = new URL(request.url);
      if (url.searchParams.get("token") !== webhookToken) {
        return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
      }
    }

    const body = (await request.json().catch(() => ({}))) as {
      message?: { data?: string; messageId?: string };
    };

    if (body.message?.data) {
      const decoded = Buffer.from(body.message.data, "base64").toString("utf8");
      console.info("[Hearth Gmail Push] Received Pub/Sub event:", decoded);
    }

    const result = await runBackgroundSync("webhook");
    return NextResponse.json({
      ok: true,
      importedCount: result.importedCount,
      autoApprovedCount: result.autoApprovedCount,
    });
  } catch (err) {
    console.error("POST /api/webhooks/gmail failed:", err);
    return NextResponse.json(
      { error: "Webhook processing error" },
      { status: 500 }
    );
  }
}
