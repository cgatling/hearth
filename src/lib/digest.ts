import crypto from "node:crypto";
import { ensureDbInitialized, getDb, loadWorkspace } from "./db";
import type { DigestLog, WorkspacePayload } from "./types";

export interface DigestPreview {
  subject: string;
  recipients: string[];
  pendingEmailsCount: number;
  upcomingTasksCount: number;
  upcomingEventsCount: number;
  billsDueCount: number;
  html: string;
  summaryText: string;
}

export function buildDigestContent(workspace: WorkspacePayload): DigestPreview {
  const { household, emails, tasks, events, reminders } = workspace;

  const recipients: string[] = [];
  if (reminders.sendToPartnerA && household.partnerAEmail) {
    recipients.push(household.partnerAEmail);
  }
  if (reminders.sendToPartnerB && household.partnerBEmail) {
    recipients.push(household.partnerBEmail);
  }

  const pendingEmails = emails.filter((e) => e.status === "pending");
  const openTasks = tasks.filter((t) => t.status === "open");
  const billsDue = openTasks.filter((t) => t.category === "bills");
  const upcomingEvents = events.slice(0, 5);

  const cadenceLabel =
    reminders.cadence === "weekly" ? "Weekly Household Brief" : "Morning Household Brief";

  const subject = `Hearth ${cadenceLabel} — ${pendingEmails.length} to review, ${openTasks.length} open tasks`;

  const partnerLabel = (assignee: string) => {
    if (assignee === "partner_a") return household.partnerAName;
    if (assignee === "partner_b") return household.partnerBName;
    return "Either of us";
  };

  const taskRows = openTasks
    .slice(0, 6)
    .map(
      (t) =>
        `<li style="margin-bottom:8px;"><strong>${t.title}</strong> — ${partnerLabel(t.assignee)}${t.dueDate ? ` · Due ${t.dueDate}` : ""}</li>`
    )
    .join("");

  const eventRows = upcomingEvents
    .map(
      (ev) =>
        `<li style="margin-bottom:8px;"><strong>${ev.title}</strong> — ${ev.date}${ev.time ? ` at ${ev.time}` : ""}${ev.location ? ` (${ev.location})` : ""}</li>`
    )
    .join("");

  const triageRows = pendingEmails
    .slice(0, 4)
    .map(
      (em) =>
        `<li style="margin-bottom:8px;"><strong>${em.subject}</strong> (${em.senderName}) — ${em.aiSummary}</li>`
    )
    .join("");

  const html = `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 600px; margin: 0 auto; background: #FAF8F5; padding: 24px; color: #1F1C18;">
    <h1 style="font-size: 22px; margin: 0 0 6px;">${household.name} — ${cadenceLabel}</h1>
    <p style="color: #6B645B; margin: 0 0 20px;">Here is what needs attention across ${household.partnerAName} &amp; ${household.partnerBName}'s shared inbox.</p>
    ${
      reminders.includePendingTriage && pendingEmails.length > 0
        ? `<div style="background:#fff; border:1px solid #EAE4DC; border-radius:12px; padding:16px; margin-bottom:16px;">
            <h2 style="font-size:15px; margin:0 0 10px; color:#C85A32;">AI Triage Queue (${pendingEmails.length} waiting for review)</h2>
            <ul style="padding-left:18px; margin:0;">${triageRows}</ul>
          </div>`
        : ""
    }
    ${
      reminders.includeOverdueTasks
        ? `<div style="background:#fff; border:1px solid #EAE4DC; border-radius:12px; padding:16px; margin-bottom:16px;">
            <h2 style="font-size:15px; margin:0 0 10px;">Shared Tasks (${openTasks.length} open)</h2>
            <ul style="padding-left:18px; margin:0;">${taskRows || "<li>All caught up!</li>"}</ul>
          </div>`
        : ""
    }
    ${
      reminders.includeUpcomingEvents
        ? `<div style="background:#fff; border:1px solid #EAE4DC; border-radius:12px; padding:16px;">
            <h2 style="font-size:15px; margin:0 0 10px;">Upcoming Events (${upcomingEvents.length})</h2>
            <ul style="padding-left:18px; margin:0;">${eventRows || "<li>No upcoming events scheduled.</li>"}</ul>
          </div>`
        : ""
    }
  </div>`;

  const summaryText = `${pendingEmails.length} emails awaiting review, ${openTasks.length} open tasks (${billsDue.length} bills), and ${upcomingEvents.length} upcoming events.`;

  return {
    subject,
    recipients,
    pendingEmailsCount: pendingEmails.length,
    upcomingTasksCount: openTasks.length,
    upcomingEventsCount: upcomingEvents.length,
    billsDueCount: billsDue.length,
    html,
    summaryText,
  };
}

export async function sendHouseholdDigest(): Promise<{
  log: DigestLog;
  preview: DigestPreview;
}> {
  await ensureDbInitialized();
  const workspace = await loadWorkspace();
  const preview = buildDigestContent(workspace);
  const now = new Date().toISOString();

  let deliveryMode: "resend" | "simulated" = "simulated";

  if (
    process.env.RESEND_API_KEY &&
    process.env.DIGEST_FROM_EMAIL &&
    preview.recipients.length > 0
  ) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.DIGEST_FROM_EMAIL,
        to: preview.recipients,
        subject: preview.subject,
        html: preview.html,
      }),
    });
    if (res.ok) {
      deliveryMode = "resend";
    }
  }

  const log: DigestLog = {
    id: `dig_${crypto.randomBytes(4).toString("hex")}`,
    sentAt: now,
    cadence: workspace.reminders.cadence,
    recipients: preview.recipients,
    subject: preview.subject,
    summaryText: preview.summaryText,
    deliveryMode,
    itemCount:
      preview.pendingEmailsCount +
      preview.upcomingTasksCount +
      preview.upcomingEventsCount,
  };

  const db = getDb();
  await db.batch(
    [
      {
        sql: `INSERT INTO digest_logs (
          id, sent_at, cadence, recipients_json, subject, summary_text, delivery_mode, item_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          log.id,
          log.sentAt,
          log.cadence,
          JSON.stringify(log.recipients),
          log.subject,
          log.summaryText,
          log.deliveryMode,
          log.itemCount,
        ],
      },
      {
        sql: "UPDATE reminder_settings SET last_sent_at = ? WHERE id = 'default'",
        args: [now],
      },
    ],
    "write"
  );

  return { log, preview };
}
