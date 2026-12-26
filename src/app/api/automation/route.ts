import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";
import { runBackgroundSync } from "@/lib/sync-engine";

const patchSchema = z.object({
  backgroundSyncEnabled: z.boolean().optional(),
  syncIntervalMinutes: z.number().int().min(5).max(120).optional(),
  gmailPushEnabled: z.boolean().optional(),
  proactiveNudgesEnabled: z.boolean().optional(),
  autoApproveEnabled: z.boolean().optional(),
  browserAlertsEnabled: z.boolean().optional(),
  pubsubTopic: z.string().max(180).optional(),
});

const postActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("dismiss_nudge"),
    nudgeId: z.string().min(1).max(120),
  }),
  z.object({ action: z.literal("reset_nudges") }),
  z.object({ action: z.literal("simulate_push") }),
  z.object({ action: z.literal("renew_watch") }),
]);

export const GET = withAuth(async () => {
  const workspace = await loadWorkspace();
  return NextResponse.json({
    automation: workspace.automation,
    runs: workspace.automationRuns,
    nudges: workspace.nudges,
  });
});

export const PATCH = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid automation settings" },
        { status: 400 }
      );
    }

    const current = (await loadWorkspace()).automation;
    const d = parsed.data;
    const nextInterval = d.syncIntervalMinutes ?? current.syncIntervalMinutes;
    const nextRunAt = new Date(Date.now() + nextInterval * 60 * 1000).toISOString();

    const db = getDb();
    await db.execute({
      sql: `UPDATE automation_settings SET
        background_sync_enabled = ?,
        sync_interval_minutes = ?,
        gmail_push_enabled = ?,
        proactive_nudges_enabled = ?,
        auto_approve_enabled = ?,
        browser_alerts_enabled = ?,
        pubsub_topic = ?,
        next_run_at = ?
        WHERE id = 'default'`,
      args: [
        (d.backgroundSyncEnabled ?? current.backgroundSyncEnabled) ? 1 : 0,
        nextInterval,
        (d.gmailPushEnabled ?? current.gmailPushEnabled) ? 1 : 0,
        (d.proactiveNudgesEnabled ?? current.proactiveNudgesEnabled) ? 1 : 0,
        (d.autoApproveEnabled ?? current.autoApproveEnabled) ? 1 : 0,
        (d.browserAlertsEnabled ?? current.browserAlertsEnabled) ? 1 : 0,
        d.pubsubTopic ?? current.pubsubTopic,
        nextRunAt,
      ],
    });

    const workspace = await loadWorkspace();
    return NextResponse.json({ workspace });
  } catch (err) {
    console.error("PATCH /api/automation failed:", err);
    return NextResponse.json(
      { error: "Failed to save automation settings" },
      { status: 500 }
    );
  }
});

export const POST = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = postActionSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid action" }, { status: 400 });
    }

    const db = getDb();
    const body = parsed.data;

    if (body.action === "dismiss_nudge") {
      await db.execute({
        sql: "INSERT OR REPLACE INTO dismissed_nudges (id, dismissed_at) VALUES (?, ?)",
        args: [body.nudgeId, new Date().toISOString()],
      });
      return NextResponse.json({ workspace: await loadWorkspace() });
    }

    if (body.action === "reset_nudges") {
      await db.execute("DELETE FROM dismissed_nudges");
      return NextResponse.json({
        message: "Restored all proactive nudges.",
        workspace: await loadWorkspace(),
      });
    }

    if (body.action === "renew_watch") {
      const expiresAt = new Date(
        Date.now() + 7 * 24 * 60 * 60 * 1000
      ).toISOString();
      await db.execute({
        sql: "UPDATE automation_settings SET watch_expires_at = ? WHERE id = 'default'",
        args: [expiresAt],
      });
      return NextResponse.json({
        message: "Gmail push watch window renewed for 7 days.",
        workspace: await loadWorkspace(),
      });
    }

    // simulate_push: inject a fresh realistic household email as if Pub/Sub pushed it
    const workspace = await loadWorkspace();
    const simulatedSamples = [
      {
        accountRole: "partner_a" as const,
        accountEmail: workspace.household.partnerAEmail,
        senderName: "Metro Fiber Internet",
        senderEmail: "billing@metrofiber.net",
        subject: "Autopay Scheduled: Fiber Gigabit Plan — $79.99 (Jan 3)",
        body: "Hi Maya, your monthly fiber internet statement for $79.99 is ready. Autopay is scheduled for January 3, 2027. No action needed unless your billing card changed.",
      },
      {
        accountRole: "partner_b" as const,
        accountEmail: workspace.household.partnerBEmail,
        senderName: "GreenLeaf Landscaping",
        senderEmail: "crew@greenleaflandscaping.com",
        subject: "Confirmed: Winter Yard Cleanup & Storm Drain Clear — Jan 6 at 8:30 AM",
        body: "Hi David, our crew is booked for winter yard cleanup and front gutter drain clearing on January 6, 2027 at 8:30 AM. Estimate $195.00. Please unlock the side yard gate the night before.",
      },
      {
        accountRole: "partner_a" as const,
        accountEmail: workspace.household.partnerAEmail,
        senderName: "UPS My Choice",
        senderEmail: "pkginfo@ups.com",
        subject: "Delivery Alert: Kitchen Countertop Espresso Machine (Signature Required)",
        body: "Your package from Williams Sonoma (tracking 1Z999W8803129451) is scheduled for delivery January 2, 2027 between 2:00 PM and 5:00 PM. Adult signature required.",
      },
    ];
    const pick =
      simulatedSamples[Math.floor(Math.random() * simulatedSamples.length)];

    const result = await runBackgroundSync("webhook", {
      bypassToggle: true,
      customEmails: [
        {
          ...pick,
          gmailMessageId: `push_${crypto.randomBytes(4).toString("hex")}`,
          receivedAt: new Date().toISOString(),
        },
      ],
    });

    return NextResponse.json({
      ...result,
      message: `Simulated Gmail push received from ${pick.senderName} (${
        result.autoApprovedCount > 0 ? "auto-approved!" : "queued in AI Triage!"
      })`,
    });
  } catch (err) {
    console.error("POST /api/automation failed:", err);
    return NextResponse.json(
      { error: "Failed to run automation action" },
      { status: 500 }
    );
  }
});
