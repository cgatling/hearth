import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const updateTaskSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  notes: z.string().max(1000).optional(),
  category: z
    .enum(["bills", "maintenance", "deliveries", "insurance", "events"])
    .optional(),
  assignee: z.enum(["partner_a", "partner_b", "either"]).optional(),
  priority: z.enum(["low", "medium", "high"]).optional(),
  status: z.enum(["open", "done"]).optional(),
  dueDate: z.string().nullable().optional(),
  amount: z.string().nullable().optional(),
});

export const PATCH = withAuth(
  async (
    request: Request,
    context: { params: Promise<{ id: string }> }
  ) => {
    try {
    await ensureDbInitialized();
    const { id } = await context.params;
    const parsed = updateTaskSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid task update" }, { status: 400 });
    }

    const workspace = await loadWorkspace();
    const existing = workspace.tasks.find((t) => t.id === id);
    if (!existing) {
      return NextResponse.json({ error: "Task not found" }, { status: 404 });
    }

    const d = parsed.data;
    const nextStatus = d.status ?? existing.status;
    const completedAt =
      nextStatus === "done"
        ? existing.completedAt || new Date().toISOString()
        : null;

    const db = getDb();
    await db.execute({
      sql: `UPDATE tasks SET
        title = ?, notes = ?, category = ?, assignee = ?, priority = ?,
        status = ?, due_date = ?, amount = ?, completed_at = ?
        WHERE id = ?`,
      args: [
        d.title ?? existing.title,
        d.notes ?? existing.notes,
        d.category ?? existing.category,
        d.assignee ?? existing.assignee,
        d.priority ?? existing.priority,
        nextStatus,
        d.dueDate !== undefined ? d.dueDate : existing.dueDate,
        d.amount !== undefined ? d.amount : existing.amount,
        completedAt,
        id,
      ],
    });

    const updated = await loadWorkspace();
    return NextResponse.json({ workspace: updated });
  } catch (err) {
    console.error("PATCH /api/tasks/[id] failed:", err);
    return NextResponse.json({ error: "Failed to update task" }, { status: 500 });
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
    await db.execute({ sql: "DELETE FROM tasks WHERE id = ?", args: [id] });
    const updated = await loadWorkspace();
    return NextResponse.json({ workspace: updated });
  } catch (err) {
    console.error("DELETE /api/tasks/[id] failed:", err);
    return NextResponse.json({ error: "Failed to delete task" }, { status: 500 });
  }
});
