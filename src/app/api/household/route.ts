import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";

const updateHouseholdSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  partnerAName: z.string().min(1).max(50).optional(),
  partnerAEmail: z.string().email().optional(),
  partnerBName: z.string().min(1).max(50).optional(),
  partnerBEmail: z.string().email().optional(),
  demoMode: z.boolean().optional(),
  autoApproveThreshold: z.number().min(50).max(100).optional(),
});

export const GET = withAuth(async () => {
  try {
    const workspace = await loadWorkspace();
    return NextResponse.json(workspace);
  } catch (err) {
    console.error("GET /api/household failed:", err);
    return NextResponse.json(
      { error: "Failed to load household workspace" },
      { status: 500 }
    );
  }
});

export const PATCH = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const body = await request.json();
    const parsed = updateHouseholdSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid household settings", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const db = getDb();
    const current = (await loadWorkspace()).household;
    const next = {
      name: parsed.data.name ?? current.name,
      partnerAName: parsed.data.partnerAName ?? current.partnerAName,
      partnerAEmail: parsed.data.partnerAEmail ?? current.partnerAEmail,
      partnerBName: parsed.data.partnerBName ?? current.partnerBName,
      partnerBEmail: parsed.data.partnerBEmail ?? current.partnerBEmail,
      demoMode: parsed.data.demoMode ?? current.demoMode,
      autoApproveThreshold:
        parsed.data.autoApproveThreshold ?? current.autoApproveThreshold,
    };

    const now = new Date().toISOString();
    await db.batch(
      [
        {
          sql: `UPDATE households SET
            name = ?, partner_a_name = ?, partner_a_email = ?,
            partner_b_name = ?, partner_b_email = ?, demo_mode = ?,
            auto_approve_threshold = ?, updated_at = ?
            WHERE id = 'default'`,
          args: [
            next.name,
            next.partnerAName,
            next.partnerAEmail,
            next.partnerBName,
            next.partnerBEmail,
            next.demoMode ? 1 : 0,
            next.autoApproveThreshold,
            now,
          ],
        },
        {
          sql: `UPDATE connected_accounts SET display_name = ?, email = ? WHERE role = 'partner_a' AND status IN ('demo', 'disconnected')`,
          args: [next.partnerAName, next.partnerAEmail],
        },
        {
          sql: `UPDATE connected_accounts SET display_name = ?, email = ? WHERE role = 'partner_b' AND status IN ('demo', 'disconnected')`,
          args: [next.partnerBName, next.partnerBEmail],
        },
      ],
      "write"
    );

    const workspace = await loadWorkspace();
    return NextResponse.json(workspace);
  } catch (err) {
    console.error("PATCH /api/household failed:", err);
    return NextResponse.json(
      { error: "Failed to update household settings" },
      { status: 500 }
    );
  }
});
