import crypto from "node:crypto";
import { ensureDbInitialized, getDb, loadWorkspace } from "./db";
import { getDemoSyncPool } from "./demo-inbox";
import { fetchLiveGmailMessagesForRole } from "./gmail";
import { triageEmail, type RawEmailInput } from "./triage";
import type { AutomationTrigger, WorkspacePayload } from "./types";

export interface SyncRunResult {
  mode: "live" | "demo";
  trigger: AutomationTrigger;
  importedCount: number;
  autoApprovedCount: number;
  emailsScanned: number;
  nudgesCount: number;
  message: string;
  workspace: WorkspacePayload;
}

export async function runBackgroundSync(
  trigger: AutomationTrigger,
  options?: { customEmails?: RawEmailInput[]; bypassToggle?: boolean }
): Promise<SyncRunResult> {
  const startedMs = Date.now();
  await ensureDbInitialized();
  const db = getDb();
  const workspace = await loadWorkspace();
  const { household, accounts, automation } = workspace;

  if (
    !options?.bypassToggle &&
    (trigger === "cron" || trigger === "worker") &&
    !automation.backgroundSyncEnabled
  ) {
    const skippedNow = new Date().toISOString();
    await db.execute({
      sql: `INSERT INTO automation_runs (
        id, trigger, ran_at, duration_ms, status, emails_scanned,
        emails_imported, auto_approved_count, nudges_count, summary
      ) VALUES (?, ?, ?, ?, 'skipped', 0, 0, 0, ?, ?)`,
      args: [
        `run_${crypto.randomBytes(4).toString("hex")}`,
        trigger,
        skippedNow,
        Date.now() - startedMs,
        workspace.nudges.length,
        "Skipped scheduled sweep because Background Sync is paused.",
      ],
    });
    return {
      mode: household.demoMode ? "demo" : "live",
      trigger,
      importedCount: 0,
      autoApprovedCount: 0,
      emailsScanned: 0,
      nudgesCount: workspace.nudges.length,
      message: "Background sync is paused in Automations.",
      workspace: await loadWorkspace(),
    };
  }

  const incoming: RawEmailInput[] = [];
  const liveAccounts = accounts.filter((a) => a.status === "connected");
  let usedMode: "live" | "demo" = "demo";

  if (options?.customEmails && options.customEmails.length > 0) {
    incoming.push(...options.customEmails);
  } else if (liveAccounts.length > 0 && !household.demoMode) {
    usedMode = "live";
    for (const acct of liveAccounts) {
      try {
        const msgs = await fetchLiveGmailMessagesForRole(acct.role);
        incoming.push(...msgs);
      } catch (err) {
        console.error(`[Hearth Sync] Failed for ${acct.role}:`, err);
      }
    }
  } else {
    const pool = getDemoSyncPool(
      household.partnerAEmail,
      household.partnerBEmail
    );
    const existingIds = new Set(workspace.emails.map((e) => e.gmailMessageId));
    const unseen = pool.filter(
      (m) => m.gmailMessageId && !existingIds.has(m.gmailMessageId)
    );
    incoming.push(...unseen.slice(0, trigger === "webhook" ? 1 : 2));
  }

  const existingIds = new Set(workspace.emails.map((e) => e.gmailMessageId));
  let importedCount = 0;
  let autoApprovedCount = 0;
  const effectiveThreshold = automation.autoApproveEnabled
    ? Math.min(household.autoApproveThreshold, 92)
    : household.autoApproveThreshold;

  for (const msg of incoming) {
    const messageId =
      msg.gmailMessageId || `msg_${crypto.randomBytes(6).toString("hex")}`;
    if (existingIds.has(messageId)) continue;

    const result = await triageEmail(
      msg,
      household.partnerAName,
      household.partnerBName
    );
    if (!result.isHouseholdRelevant) continue;

    const emailId = `em_${crypto.randomBytes(5).toString("hex")}`;
    const autoApprove =
      automation.autoApproveEnabled && result.confidence >= effectiveThreshold;
    const now = new Date().toISOString();

    await db.execute({
      sql: `INSERT INTO triaged_emails (
        id, gmail_message_id, account_role, account_email, sender_name, sender_email,
        subject, snippet, body_preview, received_at, category, confidence, ai_summary,
        ai_engine, metadata_json, proposed_tasks_json, proposed_events_json, status, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        emailId,
        messageId,
        msg.accountRole,
        msg.accountEmail,
        msg.senderName,
        msg.senderEmail,
        msg.subject,
        msg.body.replace(/\s+/g, " ").trim().slice(0, 160),
        msg.body.slice(0, 1200),
        msg.receivedAt || now,
        result.category,
        result.confidence,
        result.aiSummary,
        result.aiEngine,
        JSON.stringify(result.metadata),
        JSON.stringify(result.proposedTasks),
        JSON.stringify(result.proposedEvents),
        autoApprove ? "approved" : "pending",
        autoApprove ? now : null,
      ],
    });

    if (autoApprove) {
      autoApprovedCount += 1;
      const ownerName =
        msg.accountRole === "partner_a"
          ? household.partnerAName
          : household.partnerBName;
      const sourceLabel = `${msg.senderName} (${ownerName}'s Gmail · Auto)`;
      for (const t of result.proposedTasks) {
        await db.execute({
          sql: `INSERT INTO tasks (
            id, title, notes, category, assignee, priority, status, due_date, amount,
            source_email_id, source_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)`,
          args: [
            `tsk_${crypto.randomBytes(4).toString("hex")}`,
            t.title,
            result.aiSummary,
            t.category,
            t.assignee,
            t.priority,
            t.dueDate,
            result.metadata.amount || null,
            emailId,
            sourceLabel,
            now,
          ],
        });
      }
      for (const ev of result.proposedEvents) {
        await db.execute({
          sql: `INSERT INTO events (
            id, title, description, date, time, end_time, location, attendees,
            category, rsvp_status, source_email_id, source_label, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'confirmed', ?, ?, ?)`,
          args: [
            `evt_${crypto.randomBytes(4).toString("hex")}`,
            ev.title,
            result.aiSummary,
            ev.date,
            ev.time,
            ev.endTime,
            ev.location,
            ev.attendees,
            ev.category,
            emailId,
            msg.senderName,
            now,
          ],
        });
      }
    }

    importedCount += 1;
    existingIds.add(messageId);
  }

  const syncTimestamp = new Date().toISOString();
  const nextRunIso = new Date(
    Date.now() + automation.syncIntervalMinutes * 60 * 1000
  ).toISOString();
  const durationMs = Date.now() - startedMs;

  const refreshedForCount = await loadWorkspace();
  const nudgesCount = refreshedForCount.nudges.length;

  const summary =
    importedCount > 0
      ? `${
          trigger === "webhook"
            ? "Gmail push webhook"
            : trigger === "cron"
              ? "Scheduled cron sweep"
              : trigger === "worker"
                ? "Background worker"
                : "Manual sync"
        } imported ${importedCount} ${importedCount === 1 ? "email" : "emails"}${
          autoApprovedCount > 0 ? ` (${autoApprovedCount} auto-approved)` : ""
        } and refreshed ${nudgesCount} proactive nudges.`
      : `${
          trigger === "webhook"
            ? "Push webhook checked"
            : "Background sweep checked"
        } both inboxes — everything up to date (${nudgesCount} active nudges).`;

  await db.batch(
    [
      {
        sql: `UPDATE connected_accounts SET
          last_synced_at = ?,
          messages_synced = messages_synced + ?
          WHERE status IN ('connected', 'demo')`,
        args: [syncTimestamp, importedCount],
      },
      {
        sql: `UPDATE automation_settings SET last_run_at = ?, next_run_at = ? WHERE id = 'default'`,
        args: [syncTimestamp, nextRunIso],
      },
      {
        sql: `INSERT INTO automation_runs (
          id, trigger, ran_at, duration_ms, status, emails_scanned,
          emails_imported, auto_approved_count, nudges_count, summary
        ) VALUES (?, ?, ?, ?, 'ok', ?, ?, ?, ?, ?)`,
        args: [
          `run_${crypto.randomBytes(4).toString("hex")}`,
          trigger,
          syncTimestamp,
          durationMs,
          incoming.length,
          importedCount,
          autoApprovedCount,
          nudgesCount,
          summary,
        ],
      },
    ],
    "write"
  );

  const finalWorkspace = await loadWorkspace();
  return {
    mode: usedMode,
    trigger,
    importedCount,
    autoApprovedCount,
    emailsScanned: incoming.length,
    nudgesCount,
    message:
      importedCount > 0
        ? `Synced ${importedCount} new household ${
            importedCount === 1 ? "email" : "emails"
          }${autoApprovedCount > 0 ? ` · ${autoApprovedCount} auto-approved` : " into AI Triage"}.`
        : usedMode === "demo"
          ? "All sample emails are synced. Try Simulate Push or Paste Email to watch real-time triage!"
          : "Both Gmail inboxes are up to date — no new household emails found.",
    workspace: finalWorkspace,
  };
}
