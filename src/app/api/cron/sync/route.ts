import { NextResponse } from "next/server";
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

  try {
    const result = await runBackgroundSync("cron");
    return NextResponse.json({
      ok: true,
      mode: result.mode,
      importedCount: result.importedCount,
      autoApprovedCount: result.autoApprovedCount,
      nudgesCount: result.nudgesCount,
      message: result.message,
    });
  } catch (err) {
    console.error("GET /api/cron/sync failed:", err);
    return NextResponse.json(
      { error: "Scheduled background sync failed" },
      { status: 500 }
    );
  }
}
