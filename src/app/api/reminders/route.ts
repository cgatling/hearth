import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { buildDigestContent } from "@/lib/digest";
import { withAuth } from "@/lib/session";

const updateRemindersSchema = z.object({
  cadence: z.enum(["daily", "weekly", "off"]).optional(),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  sendHour: z.number().int().min(0).max(23).optional(),
  timezone: z.string().min(1).max(60).optional(),
  includeOverdueTasks: z.boolean().optional(),
  includeUpcomingEvents: z.boolean().optional(),
  includePendingTriage: z.boolean().optional(),
  includeBillsDue: z.boolean().optional(),
  sendToPartnerA: z.boolean().optional(),
  sendToPartnerB: z.boolean().optional(),
});

export const GET = withAuth(async () => {
  const workspace = await loadWorkspace();
  return NextResponse.json({
    reminders: workspace.reminders,
    preview: buildDigestContent(workspace),
    logs: workspace.digestLogs,
  });
});

export const PATCH = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = updateRemindersSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid reminder settings" },
        { status: 400 }
      );
    }

    const current = (await loadWorkspace()).reminders;
    const d = parsed.data;
    const next = {
      cadence: d.cadence ?? current.cadence,
      dayOfWeek: d.dayOfWeek ?? current.dayOfWeek,
      sendHour: d.sendHour ?? current.sendHour,
      timezone: d.timezone ?? current.timezone,
      includeOverdueTasks: d.includeOverdueTasks ?? current.includeOverdueTasks,
      includeUpcomingEvents:
        d.includeUpcomingEvents ?? current.includeUpcomingEvents,
      includePendingTriage:
        d.includePendingTriage ?? current.includePendingTriage,
      includeBillsDue: d.includeBillsDue ?? current.includeBillsDue,
      sendToPartnerA: d.sendToPartnerA ?? current.sendToPartnerA,
      sendToPartnerB: d.sendToPartnerB ?? current.sendToPartnerB,
    };

    const db = getDb();
    await db.execute({
      sql: `UPDATE reminder_settings SET
        cadence = ?, day_of_week = ?, send_hour = ?, timezone = ?,
        include_overdue_tasks = ?, include_upcoming_events = ?,
        include_pending_triage = ?, include_bills_due = ?,
        send_to_partner_a = ?, send_to_partner_b = ?
        WHERE id = 'default'`,
      args: [
        next.cadence,
        next.dayOfWeek,
        next.sendHour,
        next.timezone,
        next.includeOverdueTasks ? 1 : 0,
        next.includeUpcomingEvents ? 1 : 0,
        next.includePendingTriage ? 1 : 0,
        next.includeBillsDue ? 1 : 0,
        next.sendToPartnerA ? 1 : 0,
        next.sendToPartnerB ? 1 : 0,
      ],
    });

    const workspace = await loadWorkspace();
    return NextResponse.json({
      workspace,
      preview: buildDigestContent(workspace),
    });
  } catch (err) {
    console.error("PATCH /api/reminders failed:", err);
    return NextResponse.json(
      { error: "Failed to save reminder settings" },
      { status: 500 }
    );
  }
});
