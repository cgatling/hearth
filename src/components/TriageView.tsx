"use client";

import { useState } from "react";
import {
  CalendarPlus,
  Check,
  CheckSquare,
  Mail,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  CATEGORY_META,
  formatRelativeTimestamp,
  formatShortDate,
  formatTime12h,
} from "@/lib/format";
import type {
  Assignee,
  HouseCategory,
  PartnerRole,
  ProposedEvent,
  ProposedTask,
  TriagedEmail,
  WorkspacePayload,
} from "@/lib/types";

interface TriageViewProps {
  workspace: WorkspacePayload;
  onApprove: (
    emailId: string,
    payload: {
      category: HouseCategory;
      proposedTasks: ProposedTask[];
      proposedEvents: ProposedEvent[];
    }
  ) => Promise<void>;
  onDismiss: (emailId: string) => Promise<void>;
  onRestore: (emailId: string) => Promise<void>;
  onOpenPasteModal: () => void;
}

export function TriageView({
  workspace,
  onApprove,
  onDismiss,
  onRestore,
  onOpenPasteModal,
}: TriageViewProps) {
  const { household, emails } = workspace;
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "dismissed">("pending");
  const [inboxFilter, setInboxFilter] = useState<"all" | PartnerRole>("all");
  const [drafts, setDrafts] = useState<
    Record<
      string,
      {
        category: HouseCategory;
        tasks: ProposedTask[];
        events: ProposedEvent[];
      }
    >
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const getDraft = (em: TriagedEmail) =>
    drafts[em.id] || {
      category: em.category,
      tasks: em.proposedTasks,
      events: em.proposedEvents,
    };

  const updateDraft = (
    em: TriagedEmail,
    updater: (prev: {
      category: HouseCategory;
      tasks: ProposedTask[];
      events: ProposedEvent[];
    }) => {
      category: HouseCategory;
      tasks: ProposedTask[];
      events: ProposedEvent[];
    }
  ) => {
    setDrafts((curr) => ({
      ...curr,
      [em.id]: updater(getDraft(em)),
    }));
  };

  const filtered = emails.filter((em) => {
    if (em.status !== statusFilter) return false;
    if (inboxFilter !== "all" && em.accountRole !== inboxFilter) return false;
    return true;
  });

  const pendingCount = emails.filter((e) => e.status === "pending").length;
  const approvedCount = emails.filter((e) => e.status === "approved").length;
  const dismissedCount = emails.filter((e) => e.status === "dismissed").length;

  return (
    <div className="list-stack" style={{ gap: 16 }}>
      <div className="filter-bar">
        <div className="segmented" role="tablist" aria-label="Triage status">
          <button
            type="button"
            className={statusFilter === "pending" ? "active" : ""}
            onClick={() => setStatusFilter("pending")}
          >
            Needs Review ({pendingCount})
          </button>
          <button
            type="button"
            className={statusFilter === "approved" ? "active" : ""}
            onClick={() => setStatusFilter("approved")}
          >
            Approved ({approvedCount})
          </button>
          <button
            type="button"
            className={statusFilter === "dismissed" ? "active" : ""}
            onClick={() => setStatusFilter("dismissed")}
          >
            Dismissed ({dismissedCount})
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div className="segmented" aria-label="Filter by inbox">
            <button
              type="button"
              className={inboxFilter === "all" ? "active" : ""}
              onClick={() => setInboxFilter("all")}
            >
              Both Inboxes
            </button>
            <button
              type="button"
              className={inboxFilter === "partner_a" ? "active" : ""}
              onClick={() => setInboxFilter("partner_a")}
            >
              {household.partnerAName}
            </button>
            <button
              type="button"
              className={inboxFilter === "partner_b" ? "active" : ""}
              onClick={() => setInboxFilter("partner_b")}
            >
              {household.partnerBName}
            </button>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={onOpenPasteModal}
            id="btn-test-paste-email"
          >
            <Sparkles size={13} /> Paste Email to Triage
          </button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <p style={{ margin: "0 0 10px", fontWeight: 600, color: "var(--ink)" }}>
            No emails in &ldquo;{statusFilter}&rdquo;
          </p>
          <p style={{ margin: 0 }}>
            Click <strong>Sync Both Inboxes</strong> in the top bar or{" "}
            <strong>Paste Email to Triage</strong> to watch AI extract tasks &amp;
            events live.
          </p>
        </div>
      ) : (
        filtered.map((em) => {
          const draft = getDraft(em);
          const isPending = em.status === "pending";
          const ownerName =
            em.accountRole === "partner_a"
              ? household.partnerAName
              : household.partnerBName;

          return (
            <article className="triage-card" key={em.id}>
              <div className="triage-top">
                <div style={{ flex: 1, minWidth: 220 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 7,
                      flexWrap: "wrap",
                    }}
                  >
                    <span className={`pill pill-${em.accountRole}`}>
                      <Mail size={11} /> {ownerName}&apos;s Gmail
                    </span>
                    <span className={`pill pill-${draft.category}`}>
                      {CATEGORY_META[draft.category].label}
                    </span>
                    <span className="pill pill-neutral">
                      <Sparkles size={11} /> {em.confidence}% match ({em.aiEngine})
                    </span>
                    <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                      {formatRelativeTimestamp(em.receivedAt)}
                    </span>
                  </div>
                  <h3 className="triage-subject">{em.subject}</h3>
                  <div style={{ fontSize: 12.5, color: "var(--ink-muted)" }}>
                    From <strong>{em.senderName}</strong> &lt;{em.senderEmail}&gt;
                  </div>
                </div>

                {isPending && (
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <select
                      className="select"
                      style={{ width: "auto", padding: "6px 9px", fontSize: 12.5 }}
                      value={draft.category}
                      aria-label="Category"
                      onChange={(e) =>
                        updateDraft(em, (p) => ({
                          ...p,
                          category: e.target.value as HouseCategory,
                        }))
                      }
                    >
                      {(Object.keys(CATEGORY_META) as HouseCategory[]).map((c) => (
                        <option key={c} value={c}>
                          {CATEGORY_META[c].label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="triage-summary-box">
                <strong style={{ color: "var(--ink)" }}>AI Summary: </strong>
                {em.aiSummary}
              </div>

              {/* Extracted Key Details */}
              <div className="meta-chips">
                {em.metadata.amount && (
                  <span className="meta-chip mono">
                    Amount: <strong>{em.metadata.amount}</strong>
                  </span>
                )}
                {em.metadata.dueDate && (
                  <span className="meta-chip mono">
                    Due: <strong>{formatShortDate(em.metadata.dueDate)}</strong>
                  </span>
                )}
                {em.metadata.eventDate && (
                  <span className="meta-chip mono">
                    Date: <strong>{formatShortDate(em.metadata.eventDate)}</strong>
                    {em.metadata.eventTime
                      ? ` at ${formatTime12h(em.metadata.eventTime)}`
                      : ""}
                  </span>
                )}
                {em.metadata.location && (
                  <span className="meta-chip">
                    Location: <strong>{em.metadata.location}</strong>
                  </span>
                )}
                {em.metadata.policyNumber && (
                  <span className="meta-chip mono">
                    Policy: <strong>{em.metadata.policyNumber}</strong>
                  </span>
                )}
                {em.metadata.trackingNumber && (
                  <span className="meta-chip mono">
                    Tracking: <strong>{em.metadata.trackingNumber}</strong>
                  </span>
                )}
                {em.metadata.confirmationCode && (
                  <span className="meta-chip mono">
                    Ref: <strong>{em.metadata.confirmationCode}</strong>
                  </span>
                )}
                {typeof em.metadata.autopay === "boolean" && (
                  <span className="meta-chip">
                    Autopay:{" "}
                    <strong>{em.metadata.autopay ? "Active" : "Manual needed"}</strong>
                  </span>
                )}
              </div>

              {/* Editable Proposed Tasks */}
              {draft.tasks.length > 0 && (
                <div className="proposed-section">
                  <div className="proposed-label">
                    <CheckSquare size={12} style={{ verticalAlign: "-1px" }} />{" "}
                    Suggested Shared Tasks ({draft.tasks.filter((t) => t.selected).length})
                  </div>
                  {draft.tasks.map((task, idx) => (
                    <div className="proposed-row" key={task.id}>
                      <input
                        type="checkbox"
                        checked={task.selected}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            tasks: p.tasks.map((t, i) =>
                              i === idx ? { ...t, selected: e.target.checked } : t
                            ),
                          }))
                        }
                      />
                      <input
                        type="text"
                        className="input"
                        style={{ flex: "1 1 240px", padding: "6px 9px" }}
                        value={task.title}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            tasks: p.tasks.map((t, i) =>
                              i === idx ? { ...t, title: e.target.value } : t
                            ),
                          }))
                        }
                      />
                      <select
                        className="select"
                        style={{ width: 120, padding: "6px 8px" }}
                        value={task.assignee}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            tasks: p.tasks.map((t, i) =>
                              i === idx
                                ? { ...t, assignee: e.target.value as Assignee }
                                : t
                            ),
                          }))
                        }
                      >
                        <option value="partner_a">{household.partnerAName}</option>
                        <option value="partner_b">{household.partnerBName}</option>
                        <option value="either">Either</option>
                      </select>
                      <input
                        type="date"
                        className="input mono"
                        style={{ width: 145, padding: "6px 8px" }}
                        value={task.dueDate || ""}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            tasks: p.tasks.map((t, i) =>
                              i === idx
                                ? { ...t, dueDate: e.target.value || null }
                                : t
                            ),
                          }))
                        }
                      />
                    </div>
                  ))}
                </div>
              )}

              {/* Editable Proposed Events */}
              {draft.events.length > 0 && (
                <div className="proposed-section">
                  <div className="proposed-label">
                    <CalendarPlus size={12} style={{ verticalAlign: "-1px" }} />{" "}
                    Suggested Calendar Events ({draft.events.filter((e) => e.selected).length})
                  </div>
                  {draft.events.map((ev, idx) => (
                    <div className="proposed-row" key={ev.id}>
                      <input
                        type="checkbox"
                        checked={ev.selected}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            events: p.events.map((item, i) =>
                              i === idx
                                ? { ...item, selected: e.target.checked }
                                : item
                            ),
                          }))
                        }
                      />
                      <input
                        type="text"
                        className="input"
                        style={{ flex: "1 1 220px", padding: "6px 9px" }}
                        value={ev.title}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            events: p.events.map((item, i) =>
                              i === idx ? { ...item, title: e.target.value } : item
                            ),
                          }))
                        }
                      />
                      <input
                        type="date"
                        className="input mono"
                        style={{ width: 145, padding: "6px 8px" }}
                        value={ev.date}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            events: p.events.map((item, i) =>
                              i === idx ? { ...item, date: e.target.value } : item
                            ),
                          }))
                        }
                      />
                      <select
                        className="select"
                        style={{ width: 120, padding: "6px 8px" }}
                        value={ev.attendees}
                        disabled={!isPending}
                        onChange={(e) =>
                          updateDraft(em, (p) => ({
                            ...p,
                            events: p.events.map((item, i) =>
                              i === idx
                                ? { ...item, attendees: e.target.value as Assignee }
                                : item
                            ),
                          }))
                        }
                      >
                        <option value="either">Both of us</option>
                        <option value="partner_a">{household.partnerAName}</option>
                        <option value="partner_b">{household.partnerBName}</option>
                      </select>
                    </div>
                  ))}
                </div>
              )}

              {/* Actions */}
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  paddingTop: 6,
                  borderTop: "1px solid var(--border)",
                  flexWrap: "wrap",
                }}
              >
                <span style={{ fontSize: 12, color: "var(--ink-muted)" }}>
                  {isPending
                    ? "Approving creates the selected tasks & events in your shared hub."
                    : `Reviewed ${formatRelativeTimestamp(em.reviewedAt)}`}
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  {isPending ? (
                    <>
                      <button
                        type="button"
                        className="btn btn-sm"
                        disabled={busyId === em.id}
                        onClick={async () => {
                          setBusyId(em.id);
                          await onDismiss(em.id);
                          setBusyId(null);
                        }}
                      >
                        <X size={13} /> Dismiss
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        disabled={busyId === em.id}
                        onClick={async () => {
                          setBusyId(em.id);
                          await onApprove(em.id, {
                            category: draft.category,
                            proposedTasks: draft.tasks,
                            proposedEvents: draft.events,
                          });
                          setBusyId(null);
                        }}
                      >
                        <Check size={13} /> Approve &amp; Add to Hub
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={busyId === em.id}
                      onClick={async () => {
                        setBusyId(em.id);
                        await onRestore(em.id);
                        setBusyId(null);
                      }}
                    >
                      <RotateCcw size={13} /> Move Back to Review
                    </button>
                  )}
                </div>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
