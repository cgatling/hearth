import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ensureDbInitialized, getDb, loadWorkspace } from "@/lib/db";
import { withAuth } from "@/lib/session";
import { triageEmail } from "@/lib/triage";

const manualEmailSchema = z.object({
  accountRole: z.enum(["partner_a", "partner_b"]),
  senderName: z.string().min(1).max(120),
  senderEmail: z.string().min(1).max(160).optional(),
  subject: z.string().min(1).max(200),
  body: z.string().min(4).max(8000),
});

export const POST = withAuth(async (request: Request) => {
  try {
    await ensureDbInitialized();
    const parsed = manualEmailSchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please fill in sender, subject, and email content." },
        { status: 400 }
      );
    }

    const workspace = await loadWorkspace();
    const { household } = workspace;
    const { accountRole, senderName, senderEmail, subject, body } = parsed.data;
    const accountEmail =
      accountRole === "partner_a"
        ? household.partnerAEmail
        : household.partnerBEmail;

    const result = await triageEmail(
      {
        accountRole,
        accountEmail,
        senderName,
        senderEmail:
          senderEmail ||
          `${senderName.toLowerCase().replace(/[^a-z0-9]/g, "")}@example.com`,
        subject,
        body,
      },
      household.partnerAName,
      household.partnerBName
    );

    const id = `em_${crypto.randomBytes(5).toString("hex")}`;
    const gmailMessageId = `manual_${crypto.randomBytes(6).toString("hex")}`;
    const now = new Date().toISOString();

    const db = getDb();
    await db.execute({
      sql: `INSERT INTO triaged_emails (
        id, gmail_message_id, account_role, account_email, sender_name, sender_email,
        subject, snippet, body_preview, received_at, category, confidence, ai_summary,
        ai_engine, metadata_json, proposed_tasks_json, proposed_events_json, status, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', NULL)`,
      args: [
        id,
        gmailMessageId,
        accountRole,
        accountEmail,
        senderName,
        senderEmail ||
          `${senderName.toLowerCase().replace(/[^a-z0-9]/g, "")}@example.com`,
        subject,
        body.replace(/\s+/g, " ").trim().slice(0, 160),
        body.slice(0, 1400),
        now,
        result.category,
        result.confidence,
        result.aiSummary,
        result.aiEngine,
        JSON.stringify(result.metadata),
        JSON.stringify(result.proposedTasks),
        JSON.stringify(result.proposedEvents),
      ],
    });

    const updated = await loadWorkspace();
    return NextResponse.json({
      id,
      result,
      workspace: updated,
    });
  } catch (err) {
    console.error("POST /api/triage failed:", err);
    return NextResponse.json(
      { error: "Failed to triage email" },
      { status: 500 }
    );
  }
});
