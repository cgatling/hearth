import { NextResponse } from "next/server";
import { loadWorkspace } from "@/lib/db";
import { sendHouseholdDigest } from "@/lib/digest";
import { isProductionDeployment } from "@/lib/session";
import { runBackgroundSync } from "@/lib/sync-engine";

export async function GET(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  if (isProductionDeployment() && !cronSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is required in production" },
      { status: 503 }
    );
  }
  if (cronSecret) {
    const auth = request.headers.get("authorization");
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  // Always sweep both inboxes right before sending the digest so morning briefs stay fresh
  await runBackgroundSync("cron");

  const workspace = await loadWorkspace();
  if (workspace.reminders.cadence === "off") {
    return NextResponse.json({ skipped: true, reason: "Reminders are off" });
  }

  if (workspace.reminders.cadence === "weekly") {
    const todayDow = new Date().getDay();
    if (todayDow !== workspace.reminders.dayOfWeek) {
      return NextResponse.json({
        skipped: true,
        reason: "Not scheduled day of week",
      });
    }
  }

  const { log } = await sendHouseholdDigest();
  return NextResponse.json({ sent: true, log });
}
