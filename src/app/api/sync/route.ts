import { NextResponse } from "next/server";
import { runBackgroundSync } from "@/lib/sync-engine";

export async function POST() {
  try {
    const result = await runBackgroundSync("manual", { bypassToggle: true });
    return NextResponse.json(result);
  } catch (err) {
    console.error("POST /api/sync failed:", err);
    return NextResponse.json(
      { error: "Failed to sync Gmail inboxes" },
      { status: 500 }
    );
  }
}
