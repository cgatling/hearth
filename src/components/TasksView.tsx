"use client";

import { useState } from "react";
import { Check, Mail, Plus, Search, Trash2 } from "lucide-react";
import { CATEGORY_META, formatAssignee, formatShortDate } from "@/lib/format";
import type {
  Assignee,
  HouseCategory,
  HouseholdTask,
  TaskPriority,
  WorkspacePayload,
} from "@/lib/types";

interface TasksViewProps {
  workspace: WorkspacePayload;
  onCreateTask: (input: {
    title: string;
    notes: string;
    category: HouseCategory;
    assignee: Assignee;
    priority: TaskPriority;
    dueDate: string | null;
  }) => Promise<void>;
  onUpdateTask: (
    id: string,
    patch: Partial<{
      status: "open" | "done";
      assignee: Assignee;
      priority: TaskPriority;
    }>
  ) => Promise<void>;
  onDeleteTask: (id: string) => Promise<void>;
}

export function TasksView({
  workspace,
  onCreateTask,
  onUpdateTask,
  onDeleteTask,
}: TasksViewProps) {
  const { household, tasks } = workspace;

  const [assigneeFilter, setAssigneeFilter] = useState<"all" | Assignee>("all");
  const [categoryFilter, setCategoryFilter] = useState<"all" | HouseCategory>("all");
  const [showCompleted, setShowCompleted] = useState(false);
  const [search, setSearch] = useState("");

  // Quick add state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<HouseCategory>("maintenance");
  const [assignee, setAssignee] = useState<Assignee>("either");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleQuickAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSubmitting(true);
    await onCreateTask({
      title: title.trim(),
      notes: "",
      category,
      assignee,
      priority,
      dueDate: dueDate || null,
    });
    setTitle("");
    setDueDate("");
    setSubmitting(false);
  };

  const filtered = tasks.filter((t) => {
    if (!showCompleted && t.status === "done") return false;
    if (assigneeFilter !== "all" && t.assignee !== assigneeFilter) return false;
    if (categoryFilter !== "all" && t.category !== categoryFilter) return false;
    if (
      search.trim() &&
      !`${t.title} ${t.notes} ${t.sourceLabel || ""}`
        .toLowerCase()
        .includes(search.toLowerCase())
    ) {
      return false;
    }
    return true;
  });

  const cycleAssignee = (current: Assignee): Assignee => {
    if (current === "partner_a") return "partner_b";
    if (current === "partner_b") return "either";
    return "partner_a";
  };

  const openCount = tasks.filter((t) => t.status === "open").length;
  const doneCount = tasks.filter((t) => t.status === "done").length;

  return (
    <div className="list-stack" style={{ gap: 18 }}>
      {/* Quick Add Card */}
      <form className="card" onSubmit={handleQuickAdd}>
        <div
          style={{
            display: "flex",
            gap: 10,
            flexWrap: "wrap",
            alignItems: "center",
          }}
        >
          <input
            type="text"
            className="input"
            id="quick-add-task-input"
            placeholder={`Add a shared task for ${household.partnerAName} & ${household.partnerBName}...`}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            style={{ flex: "1 1 260px" }}
          />
          <select
            className="select"
            style={{ width: 135 }}
            value={assignee}
            onChange={(e) => setAssignee(e.target.value as Assignee)}
            aria-label="Task assignee"
          >
            <option value="either">Either of us</option>
            <option value="partner_a">{household.partnerAName}</option>
            <option value="partner_b">{household.partnerBName}</option>
          </select>
          <select
            className="select"
            style={{ width: 155 }}
            value={category}
            onChange={(e) => setCategory(e.target.value as HouseCategory)}
            aria-label="Task category"
          >
            {(Object.keys(CATEGORY_META) as HouseCategory[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_META[c].shortLabel}
              </option>
            ))}
          </select>
          <select
            className="select"
            style={{ width: 115 }}
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            aria-label="Task priority"
          >
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
          <input
            type="date"
            className="input mono"
            style={{ width: 145 }}
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            aria-label="Task due date"
          />
          <button
            type="submit"
            className="btn btn-primary"
            disabled={submitting || !title.trim()}
            id="quick-add-task-submit"
          >
            <Plus size={15} /> Add Task
          </button>
        </div>
      </form>

      {/* Filters */}
      <div className="filter-bar">
        <div className="segmented" aria-label="Filter by assignee">
          <button
            type="button"
            className={assigneeFilter === "all" ? "active" : ""}
            onClick={() => setAssigneeFilter("all")}
          >
            Everyone ({openCount})
          </button>
          <button
            type="button"
            className={assigneeFilter === "partner_a" ? "active" : ""}
            onClick={() => setAssigneeFilter("partner_a")}
          >
            {household.partnerAName}
          </button>
          <button
            type="button"
            className={assigneeFilter === "partner_b" ? "active" : ""}
            onClick={() => setAssigneeFilter("partner_b")}
          >
            {household.partnerBName}
          </button>
          <button
            type="button"
            className={assigneeFilter === "either" ? "active" : ""}
            onClick={() => setAssigneeFilter("either")}
          >
            Either
          </button>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ position: "relative" }}>
            <Search
              size={14}
              style={{
                position: "absolute",
                left: 10,
                top: "50%",
                transform: "translateY(-50%)",
                color: "var(--ink-muted)",
              }}
            />
            <input
              type="text"
              className="input"
              placeholder="Search tasks..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 30, width: 190 }}
            />
          </div>
          <select
            className="select"
            style={{ width: 155 }}
            value={categoryFilter}
            onChange={(e) =>
              setCategoryFilter(e.target.value as "all" | HouseCategory)
            }
          >
            <option value="all">All Categories</option>
            {(Object.keys(CATEGORY_META) as HouseCategory[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_META[c].label}
              </option>
            ))}
          </select>
          <label
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12.5,
              color: "var(--ink-secondary)",
              cursor: "pointer",
            }}
          >
            <input
              type="checkbox"
              checked={showCompleted}
              onChange={(e) => setShowCompleted(e.target.checked)}
            />
            Show done ({doneCount})
          </label>
        </div>
      </div>

      {/* Task List */}
      <section className="card">
        {filtered.length === 0 ? (
          <div className="empty-state">
            No matching tasks. Try adjusting filters or add a new task above.
          </div>
        ) : (
          <div className="list-stack">
            {filtered.map((task: HouseholdTask) => (
              <div
                className={`row-item ${task.status === "done" ? "done" : ""}`}
                key={task.id}
              >
                <button
                  type="button"
                  className={`task-check ${task.status === "done" ? "checked" : ""}`}
                  onClick={() =>
                    onUpdateTask(task.id, {
                      status: task.status === "done" ? "open" : "done",
                    })
                  }
                  aria-label={`Toggle "${task.title}"`}
                >
                  {task.status === "done" && <Check size={13} />}
                </button>

                <div className="task-main">
                  <div className="task-title">{task.title}</div>
                  {task.notes && (
                    <div
                      style={{
                        fontSize: 12.5,
                        color: "var(--ink-secondary)",
                        marginTop: 3,
                      }}
                    >
                      {task.notes}
                    </div>
                  )}
                  <div className="task-meta">
                    <button
                      type="button"
                      className={`pill pill-${task.assignee}`}
                      style={{ border: "none" }}
                      title="Click to reassign"
                      onClick={() =>
                        onUpdateTask(task.id, {
                          assignee: cycleAssignee(task.assignee),
                        })
                      }
                    >
                      {formatAssignee(task.assignee, household)}
                    </button>
                    <span className={`pill pill-${task.category}`}>
                      {CATEGORY_META[task.category].shortLabel}
                    </span>
                    <span className={`pill pill-${task.priority}`}>
                      {task.priority}
                    </span>
                    {task.dueDate && (
                      <span className="mono">
                        Due {formatShortDate(task.dueDate)}
                      </span>
                    )}
                    {task.amount && (
                      <span className="mono" style={{ fontWeight: 600 }}>
                        {task.amount}
                      </span>
                    )}
                    {task.sourceLabel && (
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Mail size={11} /> {task.sourceLabel}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  className="btn btn-danger-ghost btn-sm"
                  aria-label={`Delete "${task.title}"`}
                  onClick={() => onDeleteTask(task.id)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
