"use client";

import { useState } from "react";
import { Mail, Receipt, Shield, Truck, Wrench } from "lucide-react";
import {
  CATEGORY_META,
  formatAssignee,
  formatShortDate,
  parseDollarAmount,
} from "@/lib/format";
import type { HouseCategory, WorkspacePayload } from "@/lib/types";

interface CategoriesViewProps {
  workspace: WorkspacePayload;
}

const HOUSE_CATS: Array<{
  key: HouseCategory;
  icon: typeof Receipt;
}> = [
  { key: "bills", icon: Receipt },
  { key: "maintenance", icon: Wrench },
  { key: "deliveries", icon: Truck },
  { key: "insurance", icon: Shield },
];

export function CategoriesView({ workspace }: CategoriesViewProps) {
  const { household, emails, tasks } = workspace;
  const [activeCat, setActiveCat] = useState<HouseCategory>("bills");

  const catEmails = emails.filter(
    (e) => e.category === activeCat && e.status !== "dismissed"
  );
  const catTasks = tasks.filter((t) => t.category === activeCat);

  return (
    <div className="list-stack" style={{ gap: 18 }}>
      <div className="stats-grid">
        {HOUSE_CATS.map(({ key, icon: Icon }) => {
          const list = emails.filter(
            (e) => e.category === key && e.status !== "dismissed"
          );
          const openTaskCount = tasks.filter(
            (t) => t.category === key && t.status === "open"
          ).length;
          const totalDollars =
            key === "bills"
              ? list.reduce(
                  (acc, item) => acc + parseDollarAmount(item.metadata.amount),
                  0
                )
              : null;

          return (
            <button
              type="button"
              key={key}
              className="stat-card"
              style={
                activeCat === key
                  ? {
                      borderColor: "var(--accent)",
                      background: "var(--surface-warm)",
                    }
                  : undefined
              }
              onClick={() => setActiveCat(key)}
            >
              <span className="stat-label">
                {CATEGORY_META[key].shortLabel}
                <span className={`pill pill-${key}`} style={{ padding: 5 }}>
                  <Icon size={14} />
                </span>
              </span>
              <span className="stat-value">
                {totalDollars !== null ? `$${totalDollars.toFixed(0)}` : list.length}
              </span>
              <span className="stat-hint">
                {list.length} {list.length === 1 ? "email" : "emails"} ·{" "}
                {openTaskCount} open {openTaskCount === 1 ? "task" : "tasks"}
              </span>
            </button>
          );
        })}
      </div>

      <div className="two-col">
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{CATEGORY_META[activeCat].label}</h2>
              <p className="card-subtitle">
                {CATEGORY_META[activeCat].description}
              </p>
            </div>
          </div>

          {catEmails.length === 0 ? (
            <div className="empty-state">
              No emails filed under {CATEGORY_META[activeCat].label} yet.
            </div>
          ) : (
            <div className="list-stack">
              {catEmails.map((em) => {
                const owner =
                  em.accountRole === "partner_a"
                    ? household.partnerAName
                    : household.partnerBName;
                return (
                  <div className="row-item" key={em.id}>
                    <div className="task-main">
                      <div
                        style={{
                          display: "flex",
                          gap: 6,
                          flexWrap: "wrap",
                          alignItems: "center",
                          marginBottom: 4,
                        }}
                      >
                        <span className={`pill pill-${em.accountRole}`}>
                          <Mail size={11} /> {owner}&apos;s Gmail
                        </span>
                        <span className="pill pill-neutral">
                          {em.status === "pending" ? "Pending review" : "In binder"}
                        </span>
                        {em.metadata.amount && (
                          <span className="pill pill-bills mono">
                            {em.metadata.amount}
                          </span>
                        )}
                        {em.metadata.policyNumber && (
                          <span className="pill pill-insurance mono">
                            {em.metadata.policyNumber}
                          </span>
                        )}
                        {em.metadata.trackingNumber && (
                          <span className="pill pill-deliveries mono">
                            {em.metadata.trackingNumber}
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
                        <span>{em.senderName}</span>
                        {em.metadata.dueDate && (
                          <span className="mono">
                            Due {formatShortDate(em.metadata.dueDate)}
                          </span>
                        )}
                        {em.metadata.eventDate && (
                          <span className="mono">
                            Scheduled {formatShortDate(em.metadata.eventDate)}
                          </span>
                        )}
                        {typeof em.metadata.autopay === "boolean" && (
                          <span>
                            {em.metadata.autopay
                              ? "Autopay active"
                              : "Manual payment needed"}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">Related Action Items</h2>
              <p className="card-subtitle">
                Tasks linked to {CATEGORY_META[activeCat].shortLabel}
              </p>
            </div>
          </div>

          {catTasks.length === 0 ? (
            <div className="empty-state">
              No tasks under {CATEGORY_META[activeCat].shortLabel}.
            </div>
          ) : (
            <div className="list-stack">
              {catTasks.map((t) => (
                <div
                  className={`row-item ${t.status === "done" ? "done" : ""}`}
                  key={t.id}
                >
                  <div className="task-main">
                    <div className="task-title">{t.title}</div>
                    <div className="task-meta">
                      <span className={`pill pill-${t.assignee}`}>
                        {formatAssignee(t.assignee, household)}
                      </span>
                      <span className={`pill pill-${t.priority}`}>
                        {t.priority}
                      </span>
                      {t.dueDate && (
                        <span className="mono">
                          Due {formatShortDate(t.dueDate)}
                        </span>
                      )}
                      <span>{t.status === "done" ? "Completed" : "Open"}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
