import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const createTaskSchema = z.object({
  title: z.string().min(1).max(200),
  notes: z.string().max(1000).optional().default(""),
  category: z
    .enum(["bills", "maintenance", "deliveries", "insurance", "events"])
    .default("maintenance"),
  assignee: z.enum(["partner_a", "partner_b", "either"]).default("either"),
  priority: z.enum(["low", "medium", "high"]).default("medium"),
  dueDate: z.string().nullable().optional().default(null),
  amount: z.string().nullable().optional().default(null),
});

export const GET = withAuth(async () => {
  const workspace = await loadWorkspace();
  return NextResponse.json({ tasks: workspace.tasks });
});

export const POST = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = createTaskSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid task payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const id = `tsk_${crypto.randomBytes(4).toString("hex")}`;
    const now = new Date().toISOString();
    const d = parsed.data;

    const db = getDb();
    await db.execute({
      sql: `INSERT INTO tasks (
        id, title, notes, category, assignee, priority, status, due_date, amount,
        source_email_id, source_label, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, NULL, 'Added manually', ?)`,
      args: [
        id,
        d.title.trim(),
        d.notes.trim(),
        d.category,
        d.assignee,
        d.priority,
        d.dueDate || null,
        d.amount || null,
        now,
      ],
    });

    const workspace = await loadWorkspace();
    return NextResponse.json({ id, workspace }, { status: 201 });
  } catch (err) {
    console.error("POST /api/tasks failed:", err);
    return NextResponse.json({ error: "Failed to create task" }, { status: 500 });
  }
});
