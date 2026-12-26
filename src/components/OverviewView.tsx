"use client";

import {
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  Inbox,
  Mail,
  Receipt,
  Shield,
  Sparkles,
  Truck,
  Wrench,
  X,
} from "lucide-react";
import {
  CATEGORY_META,
  formatAssignee,
  formatShortDate,
  formatTime12h,
  parseDollarAmount,
} from "@/lib/format";
import type {
  HouseCategory,
  HouseholdTask,
  TriagedEmail,
  WorkspacePayload,
} from "@/lib/types";

interface OverviewViewProps {
  workspace: WorkspacePayload;
  onNavigate: (tab: string) => void;
  onQuickApproveEmail: (email: TriagedEmail) => Promise<void>;
  onToggleTask: (task: HouseholdTask) => Promise<void>;
  onDismissNudge: (nudgeId: string) => Promise<void>;
}

const CAT_ICON: Record<HouseCategory, typeof Receipt> = {
  bills: Receipt,
  maintenance: Wrench,
  deliveries: Truck,
  insurance: Shield,
  events: Calendar,
};

export function OverviewView({
  workspace,
  onNavigate,
  onQuickApproveEmail,
  onToggleTask,
  onDismissNudge,
}: OverviewViewProps) {
  const { household, emails, tasks, events, nudges, automation } = workspace;

  const pendingEmails = emails.filter((e) => e.status === "pending");
  const openTasks = tasks.filter((t) => t.status === "open");
  const highPriorityCount = openTasks.filter((t) => t.priority === "high").length;

  const billEmails = emails.filter(
    (e) => e.category === "bills" && e.status !== "dismissed"
  );
  const billsTotal = billEmails.reduce(
    (sum, em) => sum + parseDollarAmount(em.metadata.amount),
    0
  );

  const upcomingEvents = events.slice(0, 4);

  return (
    <>
      {/* Proactive Brief & Smart Nudges */}
      {nudges.length > 0 && (
        <section className="proactive-banner" aria-label="Proactive household brief">
          <div className="proactive-header">
            <div className="proactive-title-group">
              <div className="proactive-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none">
                  <path
                    d="M12 2C12.7 7.6 16.4 11.3 22 12C16.4 12.7 12.7 16.4 12 22C11.3 16.4 7.6 12.7 2 12C7.6 11.3 11.3 7.6 12 2Z"
                    fill="#1a73e8"
                  />
                </svg>
              </div>
              <div>
                <h2 className="card-title" style={{ fontSize: 17 }}>
                  Proactive Brief for {household.partnerAName} &amp;{" "}
                  {household.partnerBName}
                </h2>
                <p className="card-subtitle">
                  {nudges.length} timely {nudges.length === 1 ? "heads-up" : "heads-ups"} spotted automatically
                  {automation.backgroundSyncEnabled
                    ? ` · Background sweep every ${automation.syncIntervalMinutes}m`
                    : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onNavigate("automations")}
            >
              Manage Automations <ArrowRight size={13} />
            </button>
          </div>

          <div className="nudge-list">
            {nudges.map((n) => (
              <div className="nudge-item" key={n.id}>
                <div className="nudge-body">
                  <span className={`pill pill-${n.severity}`}>
                    {n.severity === "urgent"
                      ? "Needs Attention"
                      : n.severity === "heads_up"
                        ? "Heads Up"
                        : "Smart Tip"}
                  </span>
                  <div className="nudge-title">{n.title}</div>
                  <div className="nudge-detail">{n.detail}</div>
                  <button
                    type="button"
                    className="btn btn-tonal btn-sm"
                    style={{ marginTop: 9 }}
                    onClick={() => onNavigate(n.actionTab)}
                  >
                    {n.actionLabel} <ArrowRight size={12} />
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: 5 }}
                  aria-label={`Dismiss ${n.title}`}
                  onClick={() => onDismissNudge(n.id)}
                >
                  <X size={14} />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Summary Metrics */}
      <section className="stats-grid" aria-label="Household summary metrics">
        <button
          type="button"
          className="stat-card"
          onClick={() => onNavigate("triage")}
          id="stat-needs-review"
        >
          <span className="stat-label">
            AI Triage Queue
            <Sparkles size={15} color="var(--accent)" />
          </span>
          <span className="stat-value">{pendingEmails.length}</span>
          <span className="stat-hint">
            {pendingEmails.length > 0
              ? "Emails ready to review & add"
              : "All synced emails reviewed"}
          </span>
        </button>

        <button
          type="button"
          className="stat-card"
          onClick={() => onNavigate("tasks")}
          id="stat-open-tasks"
        >
          <span className="stat-label">
            Shared Open Tasks
            <CheckCircle2 size={15} color="var(--success)" />
          </span>
          <span className="stat-value">{openTasks.length}</span>
          <span className="stat-hint">
            {highPriorityCount > 0
              ? `${highPriorityCount} high priority`
              : "Everything on track"}
          </span>
        </button>

        <button
          type="button"
          className="stat-card"
          onClick={() => onNavigate("events")}
          id="stat-upcoming-events"
        >
          <span className="stat-label">
            Upcoming Events
            <Calendar size={15} color="var(--cat-events)" />
          </span>
          <span className="stat-value">{events.length}</span>
          <span className="stat-hint">
            {upcomingEvents[0]
              ? `Next: ${formatShortDate(upcomingEvents[0].date)}`
              : "No upcoming events"}
          </span>
        </button>

        <button
          type="button"
          className="stat-card"
          onClick={() => onNavigate("categories")}
          id="stat-bills-tracked"
        >
          <span className="stat-label">
            Bills Tracked
            <Receipt size={15} color="var(--cat-bills)" />
          </span>
          <span className="stat-value mono" style={{ fontSize: 27 }}>
            ${billsTotal.toFixed(0)}
          </span>
          <span className="stat-hint">
            Across {billEmails.length} active{" "}
            {billEmails.length === 1 ? "statement" : "statements"}
          </span>
        </button>
      </section>

      <div className="two-col">
        <div className="list-stack" style={{ gap: 18 }}>
          {/* Pending AI Triage Quick Strip */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Needs Your Review</h2>
                <p className="card-subtitle">
                  AI-extracted household emails from {household.partnerAName} &amp;{" "}
                  {household.partnerBName}&apos;s inboxes
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate("triage")}
              >
                Open Queue <ArrowRight size={13} />
              </button>
            </div>

            {pendingEmails.length === 0 ? (
              <div className="empty-state">
                <Inbox size={22} style={{ marginBottom: 6 }} />
                <div>
                  Inbox triage is completely clear. Click{" "}
                  <strong>Sync Both Inboxes</strong> above to pull new emails.
                </div>
              </div>
            ) : (
              <div className="list-stack">
                {pendingEmails.slice(0, 3).map((em) => (
                  <div className="row-item" key={em.id}>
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
                        <span className={`pill pill-${em.category}`}>
                          {CATEGORY_META[em.category].shortLabel}
                        </span>
                        <span className={`pill pill-${em.accountRole}`}>
                          <Mail size={11} />
                          {em.accountRole === "partner_a"
                            ? household.partnerAName
                            : household.partnerBName}
                          &apos;s Gmail
                        </span>
                        {em.metadata.amount && (
                          <span className="pill pill-neutral mono">
                            {em.metadata.amount}
                          </span>
                        )}
                      </div>
                      <div className="task-title">{em.subject}</div>
                      <div
                        style={{
                          fontSize: 12.5,
                          color: "var(--ink-secondary)",
                          marginTop: 4,
                        }}
                      >
                        {em.aiSummary}
                      </div>
                      <div className="task-meta">
                        <span>
                          +{em.proposedTasks.length}{" "}
                          {em.proposedTasks.length === 1 ? "task" : "tasks"}
                        </span>
                        {em.proposedEvents.length > 0 && (
                          <span>
                            +{em.proposedEvents.length}{" "}
                            {em.proposedEvents.length === 1 ? "event" : "events"}
                          </span>
                        )}
                        <span>{em.confidence}% match</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => onQuickApproveEmail(em)}
                    >
                      <Check size={13} /> Approve
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Shared Tasks Due Soon */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Priority Tasks Together</h2>
                <p className="card-subtitle">
                  Next action items across both of you
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate("tasks")}
              >
                All Tasks ({openTasks.length}) <ArrowRight size={13} />
              </button>
            </div>

            {openTasks.length === 0 ? (
              <div className="empty-state">
                All shared household tasks are done!
              </div>
            ) : (
              <div className="list-stack">
                {openTasks.slice(0, 5).map((task) => (
                  <div className="row-item" key={task.id}>
                    <button
                      type="button"
                      className={`task-check ${task.status === "done" ? "checked" : ""}`}
                      onClick={() => onToggleTask(task)}
                      aria-label={`Mark "${task.title}" complete`}
                    >
                      {task.status === "done" && <Check size={13} />}
                    </button>
                    <div className="task-main">
                      <div className="task-title">{task.title}</div>
                      <div className="task-meta">
                        <span className={`pill pill-${task.assignee}`}>
                          {formatAssignee(task.assignee, household)}
                        </span>
                        <span className={`pill pill-${task.category}`}>
                          {CATEGORY_META[task.category].shortLabel}
                        </span>
                        {task.dueDate && (
                          <span className="mono">
                            Due {formatShortDate(task.dueDate)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="list-stack" style={{ gap: 18 }}>
          {/* Upcoming Events */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Coming Up on Calendar</h2>
                <p className="card-subtitle">
                  Confirmed visits, deliveries &amp; plans
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate("events")}
              >
                Calendar <ArrowRight size={13} />
              </button>
            </div>

            <div className="list-stack">
              {upcomingEvents.map((ev) => (
                <div className="row-item" key={ev.id}>
                  <div
                    style={{
                      minWidth: 52,
                      textAlign: "center",
                      padding: "6px 8px",
                      borderRadius: 12,
                      background: "var(--surface)",
                      border: "1px solid var(--border)",
                    }}
                  >
                    <div
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: "uppercase",
                        color: "var(--accent)",
                      }}
                    >
                      {new Date(`${ev.date}T12:00:00`).toLocaleDateString(
                        "en-US",
                        { month: "short" }
                      )}
                    </div>
                    <div
                      className="display-font"
                      style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.1 }}
                    >
                      {ev.date.slice(8, 10)}
                    </div>
                  </div>
                  <div className="task-main">
                    <div className="task-title">{ev.title}</div>
                    <div className="task-meta">
                      {ev.time && <span>{formatTime12h(ev.time)}</span>}
                      {ev.location && <span>· {ev.location}</span>}
                    </div>
                    <div style={{ marginTop: 6, display: "flex", gap: 6 }}>
                      <span className={`pill pill-${ev.attendees}`}>
                        {ev.attendees === "either"
                          ? "Both of us"
                          : formatAssignee(ev.attendees, household)}
                      </span>
                      <span className={`pill pill-${ev.category}`}>
                        {CATEGORY_META[ev.category].shortLabel}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* House Categories Snapshot */}
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">House Binder</h2>
                <p className="card-subtitle">
                  Auto-organized from both inboxes
                </p>
              </div>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => onNavigate("categories")}
              >
                Explore <ArrowRight size={13} />
              </button>
            </div>
            <div className="list-stack" style={{ gap: 8 }}>
              {(
                ["bills", "maintenance", "deliveries", "insurance"] as HouseCategory[]
              ).map((cat) => {
                const Icon = CAT_ICON[cat];
                const emailCount = emails.filter(
                  (e) => e.category === cat && e.status !== "dismissed"
                ).length;
                const taskCount = openTasks.filter((t) => t.category === cat).length;
                return (
                  <button
                    type="button"
                    key={cat}
                    className="row-item"
                    style={{
                      width: "100%",
                      textAlign: "left",
                      alignItems: "center",
                    }}
                    onClick={() => onNavigate("categories")}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                      <span
                        className={`pill pill-${cat}`}
                        style={{ padding: 8, borderRadius: 10 }}
                      >
                        <Icon size={16} />
                      </span>
                      <div>
                        <div style={{ fontWeight: 600 }}>
                          {CATEGORY_META[cat].label}
                        </div>
                        <div style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                          {emailCount} emails · {taskCount} open{" "}
                          {taskCount === 1 ? "task" : "tasks"}
                        </div>
                      </div>
                    </div>
                    <ArrowRight size={14} color="var(--ink-muted)" />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
