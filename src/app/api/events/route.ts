import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const createEventSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(1000).optional().default(""),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().nullable().optional().default(null),
  endTime: z.string().nullable().optional().default(null),
  location: z.string().nullable().optional().default(null),
  attendees: z.enum(["partner_a", "partner_b", "either"]).default("either"),
  category: z
    .enum(["bills", "maintenance", "deliveries", "insurance", "events"])
    .default("events"),
  rsvpStatus: z
    .enum(["confirmed", "needs_rsvp", "tentative"])
    .default("confirmed"),
});

export const GET = withAuth(async () => {
  const workspace = await loadWorkspace();
  return NextResponse.json({ events: workspace.events });
});

export const POST = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = createEventSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid event payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const id = `evt_${crypto.randomBytes(4).toString("hex")}`;
    const now = new Date().toISOString();
    const d = parsed.data;

    const db = getDb();
    await db.execute({
      sql: `INSERT INTO events (
        id, title, description, date, time, end_time, location, attendees,
        category, rsvp_status, source_email_id, source_label, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 'Household Calendar', ?)`,
      args: [
        id,
        d.title.trim(),
        d.description.trim(),
        d.date,
        d.time || null,
        d.endTime || null,
        d.location || null,
        d.attendees,
        d.category,
        d.rsvpStatus,
        now,
      ],
    });

    const workspace = await loadWorkspace();
    return NextResponse.json({ id, workspace }, { status: 201 });
  } catch (err) {
    console.error("POST /api/events failed:", err);
    return NextResponse.json({ error: "Failed to create event" }, { status: 500 });
  }
});
