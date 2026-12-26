"use client";

import { useState } from "react";
import {
  Activity,
  BellRing,
  CheckCircle2,
  Clock,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Webhook,
  Zap,
} from "lucide-react";
import { formatRelativeTimestamp } from "@/lib/format";
import type { AutomationSettings, WorkspacePayload } from "@/lib/types";

interface AutomationsViewProps {
  workspace: WorkspacePayload;
  onUpdateAutomation: (patch: Partial<AutomationSettings>) => Promise<void>;
  onSimulatePush: () => Promise<void>;
  onRenewWatch: () => Promise<void>;
  onResetNudges: () => Promise<void>;
  onRunSyncNow: () => Promise<void>;
  onEnableBrowserAlerts: () => Promise<void>;
}

const TRIGGER_LABEL: Record<string, string> = {
  cron: "Scheduled Cron",
  webhook: "Gmail Push",
  manual: "Manual Sync",
  worker: "Self-Hosted Worker",
};

export function AutomationsView({
  workspace,
  onUpdateAutomation,
  onSimulatePush,
  onRenewWatch,
  onResetNudges,
  onRunSyncNow,
  onEnableBrowserAlerts,
}: AutomationsViewProps) {
  const { automation, automationRuns, integrations, household, nudges } = workspace;
  const [busy, setBusy] = useState<string | null>(null);
  const [pubsubTopic, setPubsubTopic] = useState(automation.pubsubTopic);

  const toggle = async (key: keyof AutomationSettings, current: boolean) => {
    setBusy(key);
    await onUpdateAutomation({ [key]: !current });
    setBusy(null);
  };

  return (
    <div className="list-stack" style={{ gap: 20 }}>
      {/* Hero Summary Card */}
      <section className="proactive-banner">
        <div className="proactive-header">
          <div className="proactive-title-group">
            <div className="proactive-icon">
              <Zap size={17} color="var(--accent)" />
            </div>
            <div>
              <h2 className="card-title">Proactive Background Engine</h2>
              <p className="card-subtitle">
                Hearth watches both Gmail inboxes automatically, runs AI triage, and nudges you before deadlines slip.
              </p>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-tonal btn-sm"
              disabled={busy === "push"}
              id="btn-simulate-push"
              onClick={async () => {
                setBusy("push");
                await onSimulatePush();
                setBusy(null);
              }}
            >
              <Webhook size={13} />
              {busy === "push" ? "Pushing..." : "Simulate Gmail Push"}
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy === "sync"}
              onClick={async () => {
                setBusy("sync");
                await onRunSyncNow();
                setBusy(null);
              }}
            >
              <RefreshCw size={13} /> Run Sweep Now
            </button>
          </div>
        </div>

        <div className="three-col">
          <div className="flow-step">
            <span className="flow-step-num">LAYER 1 · INGEST</span>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              Gmail Push + Scheduled Sweep
            </div>
            <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
              Pub/Sub webhooks deliver new emails in seconds. Cron sweep runs every{" "}
              <strong className="mono">{automation.syncIntervalMinutes}m</strong> as a safety net.
            </div>
          </div>

          <div className="flow-step">
            <span className="flow-step-num">LAYER 2 · TRIAGE</span>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              AI Classification &amp; Auto-File
            </div>
            <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
              Extracts bills, quotes, renewals, and invites. Items above{" "}
              <strong className="mono">
                {automation.autoApproveEnabled
                  ? `${Math.min(household.autoApproveThreshold, 92)}%`
                  : "off"}
              </strong>{" "}
              auto-file to Tasks &amp; Calendar.
            </div>
          </div>

          <div className="flow-step">
            <span className="flow-step-num">LAYER 3 · NUDGE</span>
            <div style={{ fontWeight: 600, fontSize: 14 }}>
              Smart Nudges &amp; Morning Brief
            </div>
            <div style={{ fontSize: 12.5, color: "var(--ink-secondary)" }}>
              Flags paused autopay, unconfirmed quotes, and delivery coverage. Sends daily brief with overnight updates.
            </div>
          </div>
        </div>
      </section>

      {/* Telemetry Strip */}
      <section className="stats-grid">
        <div className="stat-card" style={{ cursor: "default" }}>
          <span className="stat-label">
            Last Background Run
            <Clock size={15} color="var(--accent)" />
          </span>
          <span style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>
            {formatRelativeTimestamp(automation.lastRunAt)}
          </span>
          <span className="stat-hint">
            Next sweep: {automation.backgroundSyncEnabled ? formatRelativeTimestamp(automation.nextRunAt) : "Paused"}
          </span>
        </div>

        <div className="stat-card" style={{ cursor: "default" }}>
          <span className="stat-label">
            Gmail Watch Window
            <ShieldCheck size={15} color="var(--success)" />
          </span>
          <span style={{ fontSize: 17, fontWeight: 600, marginTop: 4 }}>
            {integrations.gmailPushConfigured ? "Live Pub/Sub" : "Demo Ready"}
          </span>
          <span className="stat-hint">
            Renews before {formatRelativeTimestamp(automation.watchExpiresAt)}
          </span>
        </div>

        <div className="stat-card" style={{ cursor: "default" }}>
          <span className="stat-label">
            Active Nudges
            <Sparkles size={15} color="var(--spark-teal)" />
          </span>
          <span className="stat-value">{nudges.length}</span>
          <span className="stat-hint">Computed live on every sync</span>
        </div>

        <div className="stat-card" style={{ cursor: "default" }}>
          <span className="stat-label">
            Runs Logged
            <Activity size={15} color="var(--spark-gold)" />
          </span>
          <span className="stat-value">{automationRuns.length}</span>
          <span className="stat-hint">Cron, webhook &amp; manual</span>
        </div>
      </section>

      {/* Controls + Activity Log */}
      <div className="two-col">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Automation Controls</h2>
              <p className="card-subtitle">
                Configure how hands-off Hearth runs in the background
              </p>
            </div>
          </div>

          <div className="list-stack" style={{ gap: 10 }}>
            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600 }}>Scheduled Background Sync</div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  Poll both Gmail accounts automatically via <code>/api/cron/sync</code>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={automation.backgroundSyncEnabled}
                aria-label="Toggle Scheduled Background Sync"
                disabled={busy === "backgroundSyncEnabled"}
                className={`switch-btn ${automation.backgroundSyncEnabled ? "on" : ""}`}
                onClick={() =>
                  toggle("backgroundSyncEnabled", automation.backgroundSyncEnabled)
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600 }}>Real-Time Gmail Push (Pub/Sub)</div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  Ingest new emails in seconds through <code>/api/webhooks/gmail</code>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={automation.gmailPushEnabled}
                aria-label="Toggle Gmail Push"
                disabled={busy === "gmailPushEnabled"}
                className={`switch-btn ${automation.gmailPushEnabled ? "on" : ""}`}
                onClick={() => toggle("gmailPushEnabled", automation.gmailPushEnabled)}
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600 }}>Auto-Approve High Confidence</div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  Automatically add routine bills &amp; deliveries (≥92% match) directly to Tasks &amp; Calendar
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={automation.autoApproveEnabled}
                aria-label="Toggle Auto-Approve"
                disabled={busy === "autoApproveEnabled"}
                className={`switch-btn ${automation.autoApproveEnabled ? "on" : ""}`}
                onClick={() =>
                  toggle("autoApproveEnabled", automation.autoApproveEnabled)
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600 }}>Proactive Household Nudges</div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  Detect paused autopay, quotes awaiting reply, and delivery coverage
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={automation.proactiveNudgesEnabled}
                aria-label="Toggle Proactive Nudges"
                disabled={busy === "proactiveNudgesEnabled"}
                className={`switch-btn ${automation.proactiveNudgesEnabled ? "on" : ""}`}
                onClick={() =>
                  toggle("proactiveNudgesEnabled", automation.proactiveNudgesEnabled)
                }
              >
                <span className="switch-thumb" />
              </button>
            </div>

            <div className="switch-row">
              <div>
                <div style={{ fontWeight: 600 }}>Browser Push Alerts (Urgent)</div>
                <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  Notify you immediately while Hearth is open when urgent bills arrive
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${automation.browserAlertsEnabled ? "btn-tonal" : ""}`}
                onClick={onEnableBrowserAlerts}
              >
                <BellRing size={13} />
                {automation.browserAlertsEnabled ? "Alerts On" : "Enable Alerts"}
              </button>
            </div>

            <div className="form-grid" style={{ marginTop: 6 }}>
              <div className="field">
                <label htmlFor="sync-interval">Sweep Frequency</label>
                <select
                  id="sync-interval"
                  className="select"
                  value={automation.syncIntervalMinutes}
                  onChange={(e) =>
                    onUpdateAutomation({
                      syncIntervalMinutes: Number(e.target.value),
                    })
                  }
                >
                  <option value={5}>Every 5 minutes (Self-hosted / Pro)</option>
                  <option value={15}>Every 15 minutes (Recommended)</option>
                  <option value={30}>Every 30 minutes</option>
                  <option value={60}>Every hour</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="pubsub-topic">Google Cloud Pub/Sub Topic</label>
                <div style={{ display: "flex", gap: 6 }}>
                  <input
                    id="pubsub-topic"
                    className="input mono"
                    style={{ fontSize: 12 }}
                    value={pubsubTopic}
                    onChange={(e) => setPubsubTopic(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onUpdateAutomation({ pubsubTopic })}
                  >
                    Save
                  </button>
                </div>
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", paddingTop: 4 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={onRenewWatch}
              >
                <CheckCircle2 size={13} /> Renew 7-Day Gmail Watch
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={onResetNudges}
              >
                <RotateCcw size={13} /> Restore Dismissed Nudges
              </button>
            </div>
          </div>
        </section>

        {/* Background Activity Log */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Background Activity Log</h2>
              <p className="card-subtitle">
                Every automatic sweep, webhook push, and manual sync
              </p>
            </div>
          </div>

          <div className="list-stack" style={{ gap: 9 }}>
            {automationRuns.length === 0 ? (
              <div className="empty-state">
                No background runs recorded yet. Click{" "}
                <strong>Simulate Gmail Push</strong> or{" "}
                <strong>Run Sweep Now</strong> to see live telemetry.
              </div>
            ) : (
              automationRuns.slice(0, 8).map((run) => (
                <div className="row-item" key={run.id} style={{ padding: "11px 13px" }}>
                  <div className="task-main">
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 6,
                        flexWrap: "wrap",
                        marginBottom: 4,
                      }}
                    >
                      <span
                        className={`pill ${
                          run.trigger === "webhook"
                            ? "pill-deliveries"
                            : run.trigger === "cron"
                              ? "pill-insurance"
                              : "pill-neutral"
                        }`}
                      >
                        {TRIGGER_LABEL[run.trigger] || run.trigger}
                      </span>
                      <span
                        className={`pill ${
                          run.status === "ok" ? "pill-events" : "pill-medium"
                        }`}
                      >
                        {run.status === "ok" ? "OK" : run.status}
                      </span>
                      <span className="mono" style={{ fontSize: 11.5, color: "var(--ink-muted)" }}>
                        {run.durationMs}ms
                      </span>
                    </div>
                    <div style={{ fontSize: 13, color: "var(--ink)", fontWeight: 500 }}>
                      {run.summary}
                    </div>
                    <div className="task-meta" style={{ marginTop: 4 }}>
                      <span>{formatRelativeTimestamp(run.ranAt)}</span>
                      <span>· {run.emailsScanned} scanned</span>
                      <span>· {run.emailsImported} imported</span>
                      {run.autoApprovedCount > 0 && (
                        <span>· {run.autoApprovedCount} auto-approved</span>
                      )}
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
