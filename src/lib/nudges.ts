import type {
  Household,
  HouseholdEvent,
  HouseholdTask,
  ProactiveNudge,
  TriagedEmail,
} from "./types";

function daysUntil(isoDate: string | null | undefined, refDateIso: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const target = new Date(`${isoDate}T12:00:00Z`).getTime();
  const ref = new Date(`${refDateIso}T12:00:00Z`).getTime();
  return Math.round((target - ref) / (1000 * 60 * 60 * 24));
}

export function computeProactiveNudges(input: {
  household: Household;
  emails: TriagedEmail[];
  tasks: HouseholdTask[];
  events: HouseholdEvent[];
  dismissedIds: Set<string>;
  referenceDate?: string;
}): ProactiveNudge[] {
  const { household, emails, tasks, events, dismissedIds } = input;
  // Use current UTC date, falling back cleanly for seeded Dec 2026 sample dates if needed
  const todayIso = input.referenceDate || new Date().toISOString().slice(0, 10);
  const nudges: ProactiveNudge[] = [];

  // 1. Paused autopay bill detection
  for (const em of emails) {
    if (em.status === "dismissed") continue;
    if (em.category === "bills" && em.metadata.autopay === false) {
      const id = `nudge_autopay_${em.id}`;
      if (!dismissedIds.has(id)) {
        nudges.push({
          id,
          kind: "autopay_alert",
          severity: "urgent",
          title: `Autopay is paused for ${em.metadata.vendor || em.senderName}`,
          detail: `${em.metadata.amount || "Statement"} ${
            em.metadata.dueDate ? `due ${em.metadata.dueDate}` : "needs manual payment"
          }. Approve to add a payment reminder task.`,
          actionLabel: em.status === "pending" ? "Review in Triage" : "Open Bills",
          actionTab: em.status === "pending" ? "triage" : "categories",
        });
      }
    }
  }

  // 2. Contractor quotes waiting on reply
  for (const em of emails) {
    if (em.status !== "pending") continue;
    if (
      em.category === "maintenance" &&
      /estimate|quote|reply to lock|confirm/i.test(`${em.subject} ${em.bodyPreview}`)
    ) {
      const id = `nudge_quote_${em.id}`;
      if (!dismissedIds.has(id)) {
        nudges.push({
          id,
          kind: "quote_reply",
          severity: "heads_up",
          title: `${em.metadata.vendor || em.senderName} slot waiting for confirmation`,
          detail: `${em.metadata.amount ? `${em.metadata.amount} quote` : "Estimate"} ready — confirming locks in ${
            em.metadata.eventDate || "their open window"
          }.`,
          actionLabel: "Confirm & Schedule",
          actionTab: "triage",
        });
      }
    }
  }

  // 3. Insurance renewal / discount deadlines
  for (const em of emails) {
    if (em.status === "dismissed") continue;
    if (
      em.category === "insurance" &&
      /discount|upload|renewal|action needed/i.test(`${em.subject} ${em.aiSummary}`)
    ) {
      const id = `nudge_ins_${em.id}`;
      if (!dismissedIds.has(id)) {
        nudges.push({
          id,
          kind: "insurance_deadline",
          severity: "heads_up",
          title: `Action needed on ${em.metadata.policyNumber || "homeowners policy"}`,
          detail: em.aiSummary.slice(0, 120),
          actionLabel: em.status === "pending" ? "Review Policy" : "Open Binder",
          actionTab: em.status === "pending" ? "triage" : "categories",
        });
      }
    }
  }

  // 4. Signature-required delivery coverage check
  const sigDelivery = events.find(
    (ev) =>
      ev.category === "deliveries" &&
      /signature|freight|white-glove/i.test(`${ev.title} ${ev.description}`)
  );
  if (sigDelivery) {
    const id = `nudge_del_${sigDelivery.id}`;
    if (!dismissedIds.has(id)) {
      const owner =
        sigDelivery.attendees === "partner_a"
          ? household.partnerAName
          : sigDelivery.attendees === "partner_b"
            ? household.partnerBName
            : "Someone";
      nudges.push({
        id,
        kind: "delivery_coverage",
        severity: "tip",
        title: `${owner} marked home for ${sigDelivery.title}`,
        detail: `${sigDelivery.date}${
          sigDelivery.time ? ` starting ${sigDelivery.time}` : ""
        }. Double-check entryway is clear and calendar is free.`,
        actionLabel: "View Calendar",
        actionTab: "events",
      });
    }
  }

  // 5. High-priority tasks due soon or unassigned ("either")
  const urgentOpen = tasks.filter(
    (t) =>
      t.status === "open" &&
      (t.priority === "high" ||
        (daysUntil(t.dueDate, todayIso) !== null &&
          (daysUntil(t.dueDate, todayIso) as number) <= 2))
  );
  if (urgentOpen.length > 0) {
    const first = urgentOpen[0];
    const id = `nudge_task_due_${urgentOpen.length}`;
    if (!dismissedIds.has(id)) {
      nudges.push({
        id,
        kind: "task_due",
        severity: "heads_up",
        title: `${urgentOpen.length} high-priority household ${
          urgentOpen.length === 1 ? "task" : "tasks"
        } active`,
        detail: `Next up: "${first.title}"${first.dueDate ? ` (due ${first.dueDate})` : ""}.`,
        actionLabel: "Open Tasks",
        actionTab: "tasks",
      });
    }
  }

  // 6. Triage backlog nudge
  const pendingCount = emails.filter((e) => e.status === "pending").length;
  if (pendingCount >= 3) {
    const id = `nudge_backlog_${pendingCount}`;
    if (!dismissedIds.has(id)) {
      nudges.push({
        id,
        kind: "triage_backlog",
        severity: "tip",
        title: `${pendingCount} triaged emails waiting for quick approval`,
        detail: `Enable Auto-Approve for ≥95% confidence in Automations to let Hearth file routine bills & deliveries automatically.`,
        actionLabel: "Tune Automations",
        actionTab: "automations",
      });
    }
  }

  return nudges.slice(0, 4);
}
