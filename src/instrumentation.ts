// Optional in-process background worker for self-hosted Docker / home-server deployments.
// Set ENABLE_BACKGROUND_WORKER="true" in .env.local to run automatic background sweeps
// without needing Vercel Cron or an external scheduler.
export async function register() {
  if (
    process.env.NEXT_RUNTIME !== "nodejs" ||
    process.env.ENABLE_BACKGROUND_WORKER !== "true"
  ) {
    return;
  }

  const minutes = Math.max(
    5,
    Number(process.env.BACKGROUND_SYNC_INTERVAL_MINUTES || 15)
  );
  const { runBackgroundSync } = await import("./lib/sync-engine");

  const globalKey = "__hearthWorkerStarted" as const;
  const g = globalThis as unknown as Record<string, boolean>;
  if (g[globalKey]) return;
  g[globalKey] = true;

  console.info(
    `[Hearth Worker] Proactive background sync active (every ${minutes}m)`
  );
  setInterval(() => {
    runBackgroundSync("worker").catch((err) => {
      console.error("[Hearth Worker] Sweep error:", err);
    });
  }, minutes * 60 * 1000);
}
