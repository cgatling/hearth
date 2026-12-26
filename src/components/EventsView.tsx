"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Plus,
  Trash2,
} from "lucide-react";
import {
  CATEGORY_META,
  formatAssignee,
  formatShortDate,
  formatTime12h,
} from "@/lib/format";
import type {
  Assignee,
  HouseCategory,
  WorkspacePayload,
} from "@/lib/types";

interface EventsViewProps {
  workspace: WorkspacePayload;
  onCreateEvent: (input: {
    title: string;
    description: string;
    date: string;
    time: string | null;
    endTime: string | null;
    location: string | null;
    attendees: Assignee;
    category: HouseCategory;
  }) => Promise<void>;
  onDeleteEvent: (id: string) => Promise<void>;
}

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function EventsView({
  workspace,
  onCreateEvent,
  onDeleteEvent,
}: EventsViewProps) {
  const { household, events, tasks } = workspace;

  const [viewYear, setViewYear] = useState(2026);
  const [viewMonth, setViewMonth] = useState(11); // 0-indexed: 11 = December
  const [selectedDate, setSelectedDate] = useState<string>("2026-12-28");
  const [showAddForm, setShowAddForm] = useState(false);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState("2026-12-29");
  const [time, setTime] = useState("18:00");
  const [location, setLocation] = useState("");
  const [attendees, setAttendees] = useState<Assignee>("either");
  const [category, setCategory] = useState<HouseCategory>("events");
  const [description, setDescription] = useState("");
  const [saving, setSaving] = useState(false);

  const calendarDays = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = first.getDay();
    const startDate = new Date(viewYear, viewMonth, 1 - startOffset);
    const cells: Array<{ iso: string; day: number; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(startDate);
      d.setDate(startDate.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
        d.getDate()
      ).padStart(2, "0")}`;
      cells.push({
        iso,
        day: d.getDate(),
        inMonth: d.getMonth() === viewMonth,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const eventsByDate = useMemo(() => {
    const map: Record<string, typeof events> = {};
    for (const ev of events) {
      if (!map[ev.date]) map[ev.date] = [];
      map[ev.date].push(ev);
    }
    return map;
  }, [events]);

  const tasksByDate = useMemo(() => {
    const map: Record<string, typeof tasks> = {};
    for (const t of tasks.filter((item) => item.status === "open" && item.dueDate)) {
      const key = t.dueDate as string;
      if (!map[key]) map[key] = [];
      map[key].push(t);
    }
    return map;
  }, [tasks]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString(
    "en-US",
    { month: "long", year: "numeric" }
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const handleAddEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !date) return;
    setSaving(true);
    await onCreateEvent({
      title: title.trim(),
      description: description.trim(),
      date,
      time: time || null,
      endTime: null,
      location: location.trim() || null,
      attendees,
      category,
    });
    setTitle("");
    setLocation("");
    setDescription("");
    setShowAddForm(false);
    setSelectedDate(date);
    setSaving(false);
  };

  const selectedDayEvents = eventsByDate[selectedDate] || [];
  const selectedDayTasks = tasksByDate[selectedDate] || [];

  return (
    <div className="list-stack" style={{ gap: 18 }}>
      <div className="two-col">
        {/* Monthly Calendar Grid */}
        <section className="card">
          <div className="card-header">
            <div>
              <h2 className="card-title">{monthLabel}</h2>
              <p className="card-subtitle">
                Click any day to inspect scheduled events &amp; task deadlines
              </p>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => shiftMonth(-1)}
                aria-label="Previous month"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setViewYear(2026);
                  setViewMonth(11);
                }}
              >
                Today
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => shiftMonth(1)}
                aria-label="Next month"
              >
                <ChevronRight size={14} />
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setShowAddForm((v) => !v)}
              >
                <Plus size={14} /> Add Event
              </button>
            </div>
          </div>

          {showAddForm && (
            <form
              onSubmit={handleAddEvent}
              style={{
                background: "var(--bg)",
                border: "1px solid var(--border)",
                borderRadius: "var(--radius-md)",
                padding: 14,
                marginBottom: 16,
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div className="form-grid">
                <div className="field">
                  <label htmlFor="ev-title">Event Title</label>
                  <input
                    id="ev-title"
                    className="input"
                    required
                    placeholder="e.g., Holiday Dinner with Neighbors"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ev-location">Location</label>
                  <input
                    id="ev-location"
                    className="input"
                    placeholder="Address or Home"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ev-date">Date</label>
                  <input
                    id="ev-date"
                    type="date"
                    className="input mono"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ev-time">Start Time</label>
                  <input
                    id="ev-time"
                    type="time"
                    className="input mono"
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="ev-attendees">Who&apos;s Attending</label>
                  <select
                    id="ev-attendees"
                    className="select"
                    value={attendees}
                    onChange={(e) => setAttendees(e.target.value as Assignee)}
                  >
                    <option value="either">Both of us</option>
                    <option value="partner_a">{household.partnerAName}</option>
                    <option value="partner_b">{household.partnerBName}</option>
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ev-category">Category</label>
                  <select
                    id="ev-category"
                    className="select"
                    value={category}
                    onChange={(e) => setCategory(e.target.value as HouseCategory)}
                  >
                    {(Object.keys(CATEGORY_META) as HouseCategory[]).map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_META[c].label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="field">
                <label htmlFor="ev-desc">Notes</label>
                <input
                  id="ev-desc"
                  className="input"
                  placeholder="Confirmation number, what to bring, etc."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => setShowAddForm(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={saving}
                >
                  Save Event
                </button>
              </div>
            </form>
          )}

          <div className="calendar-grid">
            {DOW.map((d) => (
              <div className="calendar-dow" key={d}>
                {d}
              </div>
            ))}
            {calendarDays.map((cell) => {
              const dayEvents = eventsByDate[cell.iso] || [];
              const dayTasks = tasksByDate[cell.iso] || [];
              const isToday = cell.iso === "2026-12-25";
              const isSelected = cell.iso === selectedDate;
              return (
                <button
                  type="button"
                  key={cell.iso}
                  className={`calendar-cell ${!cell.inMonth ? "outside" : ""} ${
                    isSelected ? "selected" : ""
                  }`}
                  onClick={() => setSelectedDate(cell.iso)}
                >
                  <div className={`calendar-day-num ${isToday ? "today" : ""}`}>
                    <span>{cell.day}</span>
                    {dayTasks.length > 0 && (
                      <span
                        title={`${dayTasks.length} task(s) due`}
                        style={{
                          width: 6,
                          height: 6,
                          borderRadius: "50%",
                          background: "var(--accent)",
                        }}
                      />
                    )}
                  </div>
                  {dayEvents.slice(0, 2).map((ev) => (
                    <span
                      key={ev.id}
                      className={`cal-chip pill-${ev.category}`}
                    >
                      {ev.title}
                    </span>
                  ))}
                  {dayEvents.length > 2 && (
                    <span style={{ fontSize: 10, color: "var(--ink-muted)" }}>
                      +{dayEvents.length - 2} more
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </section>

        {/* Right column: Selected Day + Full Upcoming Timeline */}
        <div className="list-stack" style={{ gap: 16 }}>
          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">{formatShortDate(selectedDate)}</h2>
                <p className="card-subtitle">
                  {selectedDayEvents.length} events · {selectedDayTasks.length}{" "}
                  tasks due
                </p>
              </div>
            </div>

            {selectedDayEvents.length === 0 && selectedDayTasks.length === 0 ? (
              <div className="empty-state" style={{ padding: "20px 14px" }}>
                Nothing scheduled for this day yet.
              </div>
            ) : (
              <div className="list-stack">
                {selectedDayEvents.map((ev) => (
                  <div className="row-item" key={ev.id}>
                    <div className="task-main">
                      <div className="task-title">{ev.title}</div>
                      {ev.description && (
                        <div
                          style={{
                            fontSize: 12.5,
                            color: "var(--ink-secondary)",
                            marginTop: 3,
                          }}
                        >
                          {ev.description}
                        </div>
                      )}
                      <div className="task-meta">
                        {ev.time && (
                          <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                            <Clock size={12} /> {formatTime12h(ev.time)}
                            {ev.endTime ? ` – ${formatTime12h(ev.endTime)}` : ""}
                          </span>
                        )}
                        {ev.location && (
                          <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                            <MapPin size={12} /> {ev.location}
                          </span>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger-ghost btn-sm"
                      onClick={() => onDeleteEvent(ev.id)}
                      aria-label={`Delete ${ev.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
                {selectedDayTasks.map((t) => (
                  <div className="row-item" key={t.id}>
                    <div className="task-main">
                      <span className="pill pill-neutral" style={{ marginBottom: 4 }}>
                        Task Due
                      </span>
                      <div className="task-title">{t.title}</div>
                      <div className="task-meta">
                        <span className={`pill pill-${t.assignee}`}>
                          {formatAssignee(t.assignee, household)}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="card">
            <div className="card-header">
              <div>
                <h2 className="card-title">Upcoming Timeline</h2>
                <p className="card-subtitle">
                  Chronological list of all household events
                </p>
              </div>
            </div>
            <div className="list-stack">
              {events.map((ev) => (
                <div className="row-item" key={ev.id}>
                  <div className="task-main">
                    <div
                      style={{
                        display: "flex",
                        gap: 6,
                        alignItems: "center",
                        flexWrap: "wrap",
                        marginBottom: 4,
                      }}
                    >
                      <span className="mono" style={{ fontSize: 12, fontWeight: 600 }}>
                        {formatShortDate(ev.date)}
                        {ev.time ? ` · ${formatTime12h(ev.time)}` : ""}
                      </span>
                      <span className={`pill pill-${ev.category}`}>
                        {CATEGORY_META[ev.category].shortLabel}
                      </span>
                      <span className={`pill pill-${ev.attendees}`}>
                        {ev.attendees === "either"
                          ? "Both of us"
                          : formatAssignee(ev.attendees, household)}
                      </span>
                    </div>
                    <div className="task-title">{ev.title}</div>
                    {ev.location && (
                      <div className="task-meta">
                        <MapPin size={12} /> {ev.location}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-danger-ghost btn-sm"
                    onClick={() => onDeleteEvent(ev.id)}
                    aria-label={`Remove ${ev.title}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
