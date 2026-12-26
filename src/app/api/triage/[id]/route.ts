import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const proposedTaskSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  dueDate: z.string().nullable(),
  assignee: z.enum(["partner_a", "partner_b", "either"]),
  priority: z.enum(["low", "medium", "high"]),
  category: z.enum(["bills", "maintenance", "deliveries", "insurance", "events"]),
  selected: z.boolean(),
});

const proposedEventSchema = z.object({
  id: z.string(),
  title: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().nullable(),
  endTime: z.string().nullable(),
  location: z.string().nullable(),
  attendees: z.enum(["partner_a", "partner_b", "either"]),
  category: z.enum(["bills", "maintenance", "deliveries", "insurance", "events"]),
  selected: z.boolean(),
});

const patchSchema = z.object({
  action: z.enum(["approve", "dismiss", "restore"]),
  category: z
    .enum(["bills", "maintenance", "deliveries", "insurance", "events"])
    .optional(),
  proposedTasks: z.array(proposedTaskSchema).optional(),
  proposedEvents: z.array(proposedEventSchema).optional(),
});

export const PATCH = withAuth(
  async (
    request: Request,
    context: { params: Promise<{ id: string }> }
  ) => {
    try {
    await ensureDbInitialized();
    const { id } = await context.params;
    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid triage update payload" },
        { status: 400 }
      );
    }

    const workspace = await loadWorkspace();
    const email = workspace.emails.find((e) => e.id === id);
    if (!email) {
      return NextResponse.json({ error: "Email not found" }, { status: 404 });
    }

    const db = getDb();
    const now = new Date().toISOString();
    const { action, category, proposedTasks, proposedEvents } = parsed.data;
    const finalCategory = category ?? email.category;
    const tasksToUse = proposedTasks ?? email.proposedTasks;
    const eventsToUse = proposedEvents ?? email.proposedEvents;

    if (action === "approve") {
      const ownerName =
        email.accountRole === "partner_a"
          ? workspace.household.partnerAName
          : workspace.household.partnerBName;
      const sourceLabel = `${email.senderName} (${ownerName}'s Gmail)`;

      for (const t of tasksToUse.filter((item) => item.selected)) {
        await db.execute({
          sql: `INSERT INTO tasks (
            id, title, notes, category, assignee, priority, status, due_date, amount,
            source_email_id, source_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)`,
          args: [
            `tsk_${crypto.randomBytes(4).toString("hex")}`,
            t.title,
            email.aiSummary,
            t.category,
            t.assignee,
            t.priority,
            t.dueDate,
            email.metadata.amount || null,
            email.id,
            sourceLabel,
            now,
          ],
        });
      }

      for (const ev of eventsToUse.filter((item) => item.selected)) {
        await db.execute({
          sql: `INSERT INTO events (
            id, title, description, date, time, end_time, location, attendees,
            category, rsvp_status, source_email_id, source_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`,
          args: [
            `evt_${crypto.randomBytes(4).toString("hex")}`,
            ev.title,
            email.aiSummary,
            ev.date,
            ev.time,
            ev.endTime,
            ev.location,
            ev.attendees,
            ev.category,
            email.id,
            email.senderName,
            now,
          ],
        });
      }

      await db.execute({
        sql: `UPDATE triaged_emails SET
          status = 'approved', category = ?, proposed_tasks_json = ?,
          proposed_events_json = ?, reviewed_at = ?
          WHERE id = ?`,
        args: [
          finalCategory,
          JSON.stringify(tasksToUse),
          JSON.stringify(eventsToUse),
          now,
          id,
        ],
      });
    } else if (action === "dismiss") {
      await db.execute({
        sql: "UPDATE triaged_emails SET status = 'dismissed', reviewed_at = ? WHERE id = ?",
        args: [now, id],
      });
    } else {
      await db.execute({
        sql: "UPDATE triaged_emails SET status = 'pending', reviewed_at = NULL WHERE id = ?",
        args: [id],
      });
    }

    const updated = await loadWorkspace();
    return NextResponse.json({ workspace: updated });
  } catch (err) {
    console.error("PATCH /api/triage/[id] failed:", err);
    return NextResponse.json(
      { error: "Failed to update triaged email" },
      { status: 500 }
    );
  }
});
