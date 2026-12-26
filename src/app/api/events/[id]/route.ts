import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const updateEventSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().max(1000).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  time: z.string().nullable().optional(),
  endTime: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  attendees: z.enum(["partner_a", "partner_b", "either"]).optional(),
  category: z
    .enum(["bills", "maintenance", "deliveries", "insurance", "events"])
    .optional(),
  rsvpStatus: z.enum(["confirmed", "needs_rsvp", "tentative"]).optional(),
});

export const PATCH = withAuth(
  async (
    request: Request,
    context: { params: Promise<{ id: string }> }
  ) => {
    try {
    await ensureDbInitialized();
    const { id } = await context.params;
    const parsed = updateEventSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid event update" }, { status: 400 });
    }

    const workspace = await loadWorkspace();
    const existing = workspace.events.find((e) => e.id === id);
    if (!existing) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    const d = parsed.data;
    const db = getDb();
    await db.execute({
      sql: `UPDATE events SET
        title = ?, description = ?, date = ?, time = ?, end_time = ?,
        location = ?, attendees = ?, category = ?, rsvp_status = ?
        WHERE id = ?`,
      args: [
        d.title ?? existing.title,
        d.description ?? existing.description,
        d.date ?? existing.date,
        d.time !== undefined ? d.time : existing.time,
        d.endTime !== undefined ? d.endTime : existing.endTime,
        d.location !== undefined ? d.location : existing.location,
        d.attendees ?? existing.attendees,
        d.category ?? existing.category,
        d.rsvpStatus ?? existing.rsvpStatus,
        id,
      ],
    });

    const updated = await loadWorkspace();
    return NextResponse.json({ workspace: updated });
  } catch (err) {
    console.error("PATCH /api/events/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update event" }, { status: 500 });
  }
});

export const DELETE = withAuth(
  async (
    _request: Request,
    context: { params: Promise<{ id: string }> }
  ) => {
    try {
    await ensureDbInitialized();
    const { id } = await context.params;
    const db = getDb();
    await db.execute({ sql: "DELETE FROM events WHERE id = ?", args: [id] });
    const updated = await loadWorkspace();
    return NextResponse.json({ workspace: updated });
  } catch (err) {
    console.error("DELETE /api/events/[id] failed:", err);
    return NextResponse.json({ error: "Failed to delete event" }, { status: 500 });
  }
});
