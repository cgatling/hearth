import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const bodySchema = z.object({
  role: z.enum(["partner_a", "partner_b"]),
  action: z.enum(["disconnect", "reconnect_demo", "update_filter"]).default("disconnect"),
  syncLabelFilter: z.string().max(60).optional(),
});

export const POST = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    }

    const db = getDb();
    const { role, action, syncLabelFilter } = parsed.data;

    if (action === "update_filter") {
      await db.execute({
        sql: "UPDATE connected_accounts SET sync_label_filter = ? WHERE role = ?",
        args: [(syncLabelFilter || "").trim(), role],
      });
    } else if (action === "reconnect_demo") {
      await db.execute({
        sql: "UPDATE connected_accounts SET status = 'demo' WHERE role = ?",
        args: [role],
      });
    } else {
      await db.execute({
        sql: `UPDATE connected_accounts SET
          status = 'disconnected', access_token_enc = NULL,
          refresh_token_enc = NULL, token_expires_at = NULL
          WHERE role = ?`,
        args: [role],
      });
    }

    const workspace = await loadWorkspace();
    return NextResponse.json(workspace);
  } catch (err) {
    console.error("POST /api/auth/disconnect failed:", err);
    return NextResponse.json(
      { error: "Failed to update account connection" },
      { status: 500 }
    );
  }
});
