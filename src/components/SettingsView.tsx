"use client";

import { useState } from "react";
import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Mail,
  Send,
  ShieldCheck,
  Sparkles,
  Unplug,
} from "lucide-react";
import {
  DAYS_OF_WEEK,
  formatRelativeTimestamp,
  formatShortDate,
} from "@/lib/format";
import type {
  PartnerRole,
  ReminderCadence,
  ReminderSettings,
  WorkspacePayload,
} from "@/lib/types";

interface SettingsViewProps {
  workspace: WorkspacePayload;
  onSaveHousehold: (patch: {
    name: string;
    partnerAName: string;
    partnerAEmail: string;
    partnerBName: string;
    partnerBEmail: string;
    demoMode: boolean;
    autoApproveThreshold: number;
  }) => Promise<void>;
  onSaveReminders: (patch: Partial<ReminderSettings>) => Promise<void>;
  onSendDigestNow: () => Promise<void>;
  onAccountAction: (
    role: PartnerRole,
    action: "disconnect" | "reconnect_demo" | "update_filter",
    syncLabelFilter?: string
  ) => Promise<void>;
}

export function SettingsView({
  workspace,
  onSaveHousehold,
  onSaveReminders,
  onSendDigestNow,
  onAccountAction,
}: SettingsViewProps) {
  const { household, accounts, reminders, digestLogs, integrations, emails, tasks, events } =
    workspace;

  const [hhName, setHhName] = useState(household.name);
  const [partnerAName, setPartnerAName] = useState(household.partnerAName);
  const [partnerAEmail, setPartnerAEmail] = useState(household.partnerAEmail);
  const [partnerBName, setPartnerBName] = useState(household.partnerBName);
  const [partnerBEmail, setPartnerBEmail] = useState(household.partnerBEmail);
  const [demoMode, setDemoMode] = useState(household.demoMode);
  const [threshold, setThreshold] = useState(household.autoApproveThreshold);
  const [savingHh, setSavingHh] = useState(false);

  const [cadence, setCadence] = useState<ReminderCadence>(reminders.cadence);
  const [dayOfWeek, setDayOfWeek] = useState(reminders.dayOfWeek);
  const [sendHour, setSendHour] = useState(reminders.sendHour);
  const [includeOverdueTasks, setIncludeOverdueTasks] = useState(
    reminders.includeOverdueTasks
  );
  const [includeUpcomingEvents, setIncludeUpcomingEvents] = useState(
    reminders.includeUpcomingEvents
  );
  const [includePendingTriage, setIncludePendingTriage] = useState(
    reminders.includePendingTriage
  );
  const [includeBillsDue, setIncludeBillsDue] = useState(
    reminders.includeBillsDue
  );
  const [sendToA, setSendToA] = useState(reminders.sendToPartnerA);
  const [sendToB, setSendToB] = useState(reminders.sendToPartnerB);
  const [savingRem, setSavingRem] = useState(false);
  const [sendingDigest, setSendingDigest] = useState(false);

  const [labelFilters, setLabelFilters] = useState<Record<PartnerRole, string>>({
    partner_a: accounts.find((a) => a.role === "partner_a")?.syncLabelFilter || "",
    partner_b: accounts.find((a) => a.role === "partner_b")?.syncLabelFilter || "",
  });

  const pendingEmails = emails.filter((e) => e.status === "pending");
  const openTasks = tasks.filter((t) => t.status === "open");

  const handleConnectGoogle = (role: PartnerRole) => {
    if (!integrations.googleOAuthConfigured) {
      alert(
        "Google OAuth is ready to activate! Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.local (steps are shown below and in README.md), then restart the server to sign in with both Google accounts."
      );
      return;
    }
    // Full-page navigation is required so /api/auth/google can set the HttpOnly CSRF cookie and 302-redirect to Google OAuth.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(
      `${window.location.origin}/api/auth/google?role=${role}`
    );
  };

  return (
    <div className="list-stack" style={{ gap: 20 }}>
      {/* Connected Gmail Accounts (Both Spouses) */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Connected Gmail Accounts</h2>
            <p className="card-subtitle">
              Both spouses sign in directly with Google (read-only Gmail access,
              encrypted AES-256-GCM token storage)
            </p>
          </div>
          <span
            className={`mode-chip ${
              integrations.googleOAuthConfigured ? "live" : ""
            }`}
          >
            <ShieldCheck size={14} />
            {integrations.googleOAuthConfigured
              ? "Google OAuth Ready"
              : "Demo Mode Active (Add Google keys to go live)"}
          </span>
        </div>

        <div className="equal-two-col">
          {accounts.map((acct) => {
            const partnerLabel =
              acct.role === "partner_a"
                ? household.partnerAName
                : household.partnerBName;
            return (
              <div
                key={acct.id}
                style={{
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-md)",
                  padding: 16,
                  background: "var(--surface-warm)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                  }}
                >
                  <div>
                    <span className={`pill pill-${acct.role}`}>
                      <Mail size={11} /> {partnerLabel}&apos;s Inbox
                    </span>
                    <div style={{ fontWeight: 700, marginTop: 6 }}>
                      {acct.displayName}
                    </div>
                    <div
                      className="mono"
                      style={{ fontSize: 12, color: "var(--ink-muted)" }}
                    >
                      {acct.email}
                    </div>
                  </div>
                  <span
                    className={`pill ${
                      acct.status === "connected"
                        ? "pill-events"
                        : acct.status === "demo"
                          ? "pill-bills"
                          : "pill-neutral"
                    }`}
                  >
                    {acct.status === "connected"
                      ? "Live Gmail"
                      : acct.status === "demo"
                        ? "Demo Connected"
                        : "Disconnected"}
                  </span>
                </div>

                <div style={{ fontSize: 12, color: "var(--ink-secondary)" }}>
                  Last synced: <strong>{formatRelativeTimestamp(acct.lastSyncedAt)}</strong>{" "}
                  · {acct.messagesSynced} messages processed
                </div>

                <div className="field">
                  <label htmlFor={`filter-${acct.role}`}>
                    Optional Gmail Label Filter (leave blank for entire primary inbox)
                  </label>
                  <div style={{ display: "flex", gap: 6 }}>
                    <input
                      id={`filter-${acct.role}`}
                      className="input"
                      placeholder="e.g., House or leave empty for AI auto-scan"
                      value={labelFilters[acct.role]}
                      onChange={(e) =>
                        setLabelFilters((prev) => ({
                          ...prev,
                          [acct.role]: e.target.value,
                        }))
                      }
                    />
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() =>
                        onAccountAction(
                          acct.role,
                          "update_filter",
                          labelFilters[acct.role]
                        )
                      }
                    >
                      Save
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => handleConnectGoogle(acct.role)}
                  >
                    <ExternalLink size={13} />
                    {acct.status === "connected"
                      ? "Reconnect Google"
                      : "Connect Google Account"}
                  </button>
                  {acct.status === "disconnected" ? (
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => onAccountAction(acct.role, "reconnect_demo")}
                    >
                      Enable Demo Sync
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => onAccountAction(acct.role, "disconnect")}
                    >
                      <Unplug size={13} /> Disconnect
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Daily / Weekly Reminders & Digest Preview */}
      <div className="two-col">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Daily &amp; Weekly Reminders</h2>
              <p className="card-subtitle">
                Automatic email brief sent to both spouses via Resend or Vercel Cron
              </p>
            </div>
            <Bell size={18} color="var(--accent)" />
          </div>

          <div className="list-stack" style={{ gap: 14 }}>
            <div className="form-grid">
              <div className="field">
                <label htmlFor="rem-cadence">Cadence</label>
                <select
                  id="rem-cadence"
                  className="select"
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as ReminderCadence)}
                >
                  <option value="daily">Daily Morning Brief</option>
                  <option value="weekly">Weekly Household Summary</option>
                  <option value="off">Paused (Off)</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="rem-hour">Delivery Time</label>
                <select
                  id="rem-hour"
                  className="select"
                  value={sendHour}
                  onChange={(e) => setSendHour(Number(e.target.value))}
                >
                  {[6, 7, 8, 9, 10, 12, 17, 18, 19, 20].map((h) => (
                    <option key={h} value={h}>
                      {h % 12 === 0 ? 12 : h % 12}:00 {h >= 12 ? "PM" : "AM"}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {cadence === "weekly" && (
              <div className="field">
                <label htmlFor="rem-dow">Day of Week</label>
                <select
                  id="rem-dow"
                  className="select"
                  value={dayOfWeek}
                  onChange={(e) => setDayOfWeek(Number(e.target.value))}
                >
                  {DAYS_OF_WEEK.map((d, i) => (
                    <option key={d} value={i}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="field">
              <label>Include in Brief</label>
              <div style={{ display: "grid", gap: 8, marginTop: 4 }}>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={includePendingTriage}
                    onChange={(e) => setIncludePendingTriage(e.target.checked)}
                  />
                  Pending AI triage emails waiting for review
                </label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={includeOverdueTasks}
                    onChange={(e) => setIncludeOverdueTasks(e.target.checked)}
                  />
                  Open &amp; upcoming shared tasks (with assignees)
                </label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={includeUpcomingEvents}
                    onChange={(e) => setIncludeUpcomingEvents(e.target.checked)}
                  />
                  Upcoming 7-day events &amp; service windows
                </label>
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={includeBillsDue}
                    onChange={(e) => setIncludeBillsDue(e.target.checked)}
                  />
                  Bills &amp; insurance renewals due soon
                </label>
              </div>
            </div>

            <div className="field">
              <label>Send Reminders To</label>
              <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 4 }}>
                <label style={{ display: "flex", gap: 7, alignItems: "center", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={sendToA}
                    onChange={(e) => setSendToA(e.target.checked)}
                  />
                  {household.partnerAName} ({household.partnerAEmail})
                </label>
                <label style={{ display: "flex", gap: 7, alignItems: "center", fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={sendToB}
                    onChange={(e) => setSendToB(e.target.checked)}
                  />
                  {household.partnerBName} ({household.partnerBEmail})
                </label>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn-primary"
                disabled={savingRem}
                onClick={async () => {
                  setSavingRem(true);
                  await onSaveReminders({
                    cadence,
                    dayOfWeek,
                    sendHour,
                    includeOverdueTasks,
                    includeUpcomingEvents,
                    includePendingTriage,
                    includeBillsDue,
                    sendToPartnerA: sendToA,
                    sendToPartnerB: sendToB,
                  });
                  setSavingRem(false);
                }}
              >
                <CheckCircle2 size={14} /> Save Reminder Schedule
              </button>
              <button
                type="button"
                className="btn"
                disabled={sendingDigest}
                id="btn-send-test-digest"
                onClick={async () => {
                  setSendingDigest(true);
                  await onSendDigestNow();
                  setSendingDigest(false);
                }}
              >
                <Send size={14} /> Send Test Digest Now
              </button>
            </div>
          </div>
        </section>

        {/* Live Digest Preview + History */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Live Digest Email Preview</h2>
              <p className="card-subtitle">
                What arrives in both inboxes on schedule
              </p>
            </div>
          </div>

          <div className="digest-preview-frame">
            <div style={{ fontSize: 11.5, color: "var(--ink-muted)", marginBottom: 6 }}>
              <strong>Subject:</strong> Hearth{" "}
              {cadence === "weekly" ? "Weekly" : "Morning"} Household Brief —{" "}
              {pendingEmails.length} to review, {openTasks.length} open tasks
            </div>
            <div style={{ fontWeight: 700, fontSize: 15, marginBottom: 10 }}>
              {household.name}
            </div>
            {includePendingTriage && (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 700, color: "var(--accent)", fontSize: 12 }}>
                  AI Triage Waiting ({pendingEmails.length})
                </div>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {pendingEmails.slice(0, 3).map((e) => (
                    <li key={e.id}>{e.subject}</li>
                  ))}
                  {pendingEmails.length === 0 && <li>All caught up!</li>}
                </ul>
              </div>
            )}
            {includeOverdueTasks && (
              <div style={{ marginBottom: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 12 }}>
                  Open Tasks ({openTasks.length})
                </div>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {openTasks.slice(0, 3).map((t) => (
                    <li key={t.id}>
                      {t.title}{" "}
                      {t.dueDate ? `(${formatShortDate(t.dueDate)})` : ""}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {includeUpcomingEvents && (
              <div>
                <div style={{ fontWeight: 700, fontSize: 12 }}>
                  Upcoming Events ({events.length})
                </div>
                <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                  {events.slice(0, 3).map((ev) => (
                    <li key={ev.id}>
                      {ev.title} — {formatShortDate(ev.date)}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div style={{ marginTop: 14 }}>
            <div className="proposed-label" style={{ marginBottom: 8 }}>
              Recent Digest Deliveries
            </div>
            <div className="list-stack" style={{ gap: 6 }}>
              {digestLogs.slice(0, 3).map((log) => (
                <div className="row-item" key={log.id} style={{ padding: "9px 12px" }}>
                  <div className="task-main">
                    <div style={{ fontWeight: 600, fontSize: 12.5 }}>
                      {log.subject}
                    </div>
                    <div className="task-meta" style={{ marginTop: 2 }}>
                      <span>{formatRelativeTimestamp(log.sentAt)}</span>
                      <span>· {log.deliveryMode}</span>
                      <span>· {log.recipients.join(", ")}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Household Profile & AI Triage Settings */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2 className="card-title">Household Profile &amp; AI Triage</h2>
            <p className="card-subtitle">
              Active AI engine:{" "}
              <strong>
                {integrations.aiProvider === "gemini"
                  ? "Google Gemini"
                  : integrations.aiProvider === "openai"
                    ? "OpenAI"
                    : "Built-in Smart Rules (add GEMINI_API_KEY or OPENAI_API_KEY to upgrade)"}
              </strong>
            </p>
          </div>
          <span className="pill pill-neutral">
            <Sparkles size={12} /> DB: {integrations.databaseUrlMode}
          </span>
        </div>

        <div className="form-grid">
          <div className="field">
            <label htmlFor="hh-name">Household Name</label>
            <input
              id="hh-name"
              className="input"
              value={hhName}
              onChange={(e) => setHhName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="hh-threshold">
              AI Auto-Approve Threshold ({threshold === 100 ? "Always review manually" : `>= ${threshold}% confidence`})
            </label>
            <input
              id="hh-threshold"
              type="range"
              min={75}
              max={100}
              step={5}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
            />
          </div>
          <div className="field">
            <label htmlFor="pa-name">Partner 1 Name</label>
            <input
              id="pa-name"
              className="input"
              value={partnerAName}
              onChange={(e) => setPartnerAName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="pa-email">Partner 1 Email</label>
            <input
              id="pa-email"
              className="input"
              value={partnerAEmail}
              onChange={(e) => setPartnerAEmail(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="pb-name">Partner 2 Name</label>
            <input
              id="pb-name"
              className="input"
              value={partnerBName}
              onChange={(e) => setPartnerBName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="pb-email">Partner 2 Email</label>
            <input
              id="pb-email"
              className="input"
              value={partnerBEmail}
              onChange={(e) => setPartnerBEmail(e.target.value)}
            />
          </div>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 14,
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 500 }}>
            <input
              type="checkbox"
              checked={demoMode}
              onChange={(e) => setDemoMode(e.target.checked)}
            />
            Run Sync in Demo Mode (uses sample household emails when Gmail OAuth isn&apos;t connected)
          </label>
          <button
            type="button"
            className="btn btn-primary"
            disabled={savingHh}
            onClick={async () => {
              setSavingHh(true);
              await onSaveHousehold({
                name: hhName,
                partnerAName,
                partnerAEmail,
                partnerBName,
                partnerBEmail,
                demoMode,
                autoApproveThreshold: threshold,
              });
              setSavingHh(false);
            }}
          >
            Save Household Settings
          </button>
        </div>
      </section>
    </div>
  );
}
