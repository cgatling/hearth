"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Calendar,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  Settings,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { AutomationsView } from "./AutomationsView";
import { CategoriesView } from "./CategoriesView";
import { EventsView } from "./EventsView";
import { OverviewView } from "./OverviewView";
import { SettingsView } from "./SettingsView";
import { TasksView } from "./TasksView";
import { TriageView } from "./TriageView";
import type {
  Assignee,
  AutomationSettings,
  HouseCategory,
  HouseholdTask,
  PartnerRole,
  ProposedEvent,
  ProposedTask,
  ReminderSettings,
  TaskPriority,
  TriagedEmail,
  WorkspacePayload,
} from "@/lib/types";

type TabId =
  | "overview"
  | "triage"
  | "tasks"
  | "events"
  | "categories"
  | "automations"
  | "settings";

const TAB_TITLES: Record<TabId, string> = {
  overview: "Household Overview",
  triage: "AI Email Triage",
  tasks: "Shared Task List",
  events: "Events & Calendar",
  categories: "House Categories",
  automations: "Proactive Automations",
  settings: "Accounts & Reminders",
};

interface HearthAppProps {
  initialWorkspace: WorkspacePayload;
  initialTab?: string;
  initialNotice?: string | null;
  signedInEmail?: string | null;
}

export function HearthApp({
  initialWorkspace,
  initialTab,
  initialNotice = null,
  signedInEmail = null,
}: HearthAppProps) {
  const resolvedInitialTab: TabId =
    initialTab && initialTab in TAB_TITLES ? (initialTab as TabId) : "overview";

  const [workspace, setWorkspace] = useState<WorkspacePayload>(initialWorkspace);
  const [activeTab, setActiveTab] = useState<TabId>(resolvedInitialTab);
  const [syncing, setSyncing] = useState(false);
  const [toast, setToast] = useState<string | null>(initialNotice);
  const [pasteModalOpen, setPasteModalOpen] = useState(false);

  const [pasteRole, setPasteRole] = useState<PartnerRole>("partner_a");
  const [pasteSender, setPasteSender] = useState("");
  const [pasteSubject, setPasteSubject] = useState("");
  const [pasteBody, setPasteBody] = useState("");
  const [triagingManual, setTriagingManual] = useState(false);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(timer);
  }, [toast]);

  // Passive background refresh heartbeat every 60s when the tab is open
  // so both spouses see new webhook-ingested items without manual reload.
  useEffect(() => {
    const id = setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch("/api/household", { cache: "no-store" });
        if (res.ok) {
          const fresh = (await res.json()) as WorkspacePayload;
          setWorkspace(fresh);
        }
      } catch {
        // Silent retry on next tick
      }
    }, 60_000);
    return () => clearInterval(id);
  }, []);

  const notifyIfAllowed = useCallback(
    (title: string, body: string) => {
      if (
        workspace.automation.browserAlertsEnabled &&
        typeof window !== "undefined" &&
        "Notification" in window &&
        Notification.permission === "granted"
      ) {
        new Notification(title, { body });
      }
    },
    [workspace.automation.browserAlertsEnabled]
  );

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await fetch("/api/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed");
      setWorkspace(data.workspace);
      showToast(data.message);
      if (data.importedCount > 0) {
        notifyIfAllowed("Hearth Synced New Emails", data.message);
        setActiveTab("triage");
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Could not sync inboxes");
    } finally {
      setSyncing(false);
    }
  };

  const handleUpdateAutomation = async (patch: Partial<AutomationSettings>) => {
    const res = await fetch("/api/automation", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Automation settings saved.");
    }
  };

  const handleSimulatePush = async () => {
    const res = await fetch("/api/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "simulate_push" }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast(data.message);
      notifyIfAllowed("New Household Email Pushed", data.message);
    }
  };

  const handleRenewWatch = async () => {
    const res = await fetch("/api/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "renew_watch" }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast(data.message);
    }
  };

  const handleDismissNudge = async (nudgeId: string) => {
    const res = await fetch("/api/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss_nudge", nudgeId }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
    }
  };

  const handleResetNudges = async () => {
    const res = await fetch("/api/automation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "reset_nudges" }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast(data.message);
    }
  };

  const handleEnableBrowserAlerts = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      showToast("Browser notifications are not supported in this browser.");
      return;
    }
    const perm =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    if (perm === "granted") {
      await handleUpdateAutomation({ browserAlertsEnabled: true });
      new Notification("Hearth Alerts Enabled", {
        body: "We'll alert you here when urgent household bills or deliveries arrive.",
      });
    } else {
      showToast("Notification permission was not granted.");
    }
  };

  const handlePasteTriage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteSender.trim() || !pasteSubject.trim() || !pasteBody.trim()) return;
    setTriagingManual(true);
    try {
      const res = await fetch("/api/triage", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          accountRole: pasteRole,
          senderName: pasteSender.trim(),
          subject: pasteSubject.trim(),
          body: pasteBody.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Triage failed");
      setWorkspace(data.workspace);
      setPasteSender("");
      setPasteSubject("");
      setPasteBody("");
      setPasteModalOpen(false);
      setActiveTab("triage");
      showToast("AI extracted category, tasks, and dates — ready for review!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Triage failed");
    } finally {
      setTriagingManual(false);
    }
  };

  const handleApproveEmail = async (
    emailId: string,
    payload: {
      category: HouseCategory;
      proposedTasks: ProposedTask[];
      proposedEvents: ProposedEvent[];
    }
  ) => {
    const res = await fetch(`/api/triage/${emailId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "approve", ...payload }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Approved! Added selected tasks & events to your shared hub.");
    }
  };

  const handleQuickApprove = async (em: TriagedEmail) => {
    await handleApproveEmail(em.id, {
      category: em.category,
      proposedTasks: em.proposedTasks,
      proposedEvents: em.proposedEvents,
    });
  };

  const handleDismissEmail = async (emailId: string) => {
    const res = await fetch(`/api/triage/${emailId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "dismiss" }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Email dismissed from triage queue.");
    }
  };

  const handleRestoreEmail = async (emailId: string) => {
    const res = await fetch(`/api/triage/${emailId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "restore" }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Moved back to Needs Review.");
    }
  };

  const handleCreateTask = async (input: {
    title: string;
    notes: string;
    category: HouseCategory;
    assignee: Assignee;
    priority: TaskPriority;
    dueDate: string | null;
  }) => {
    const res = await fetch("/api/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Added task to shared list.");
    }
  };

  const handleUpdateTask = async (
    id: string,
    patch: Partial<{ status: "open" | "done"; assignee: Assignee; priority: TaskPriority }>
  ) => {
    const res = await fetch(`/api/tasks/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
    }
  };

  const handleToggleTask = async (task: HouseholdTask) => {
    await handleUpdateTask(task.id, {
      status: task.status === "done" ? "open" : "done",
    });
  };

  const handleDeleteTask = async (id: string) => {
    const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Task removed.");
    }
  };

  const handleCreateEvent = async (input: {
    title: string;
    description: string;
    date: string;
    time: string | null;
    endTime: string | null;
    location: string | null;
    attendees: Assignee;
    category: HouseCategory;
  }) => {
    const res = await fetch("/api/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Event added to household calendar.");
    }
  };

  const handleDeleteEvent = async (id: string) => {
    const res = await fetch(`/api/events/${id}`, { method: "DELETE" });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Event removed from calendar.");
    }
  };

  const handleSaveHousehold = async (patch: {
    name: string;
    partnerAName: string;
    partnerAEmail: string;
    partnerBName: string;
    partnerBEmail: string;
    demoMode: boolean;
    autoApproveThreshold: number;
  }) => {
    const res = await fetch("/api/household", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data);
      showToast("Household profile saved.");
    }
  };

  const handleSaveReminders = async (patch: Partial<ReminderSettings>) => {
    const res = await fetch("/api/reminders", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast("Reminder schedule updated.");
    }
  };

  const handleSendDigestNow = async () => {
    const res = await fetch("/api/reminders/send-digest", { method: "POST" });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data.workspace);
      showToast(data.message);
    }
  };

  const handleAccountAction = async (
    role: PartnerRole,
    action: "disconnect" | "reconnect_demo" | "update_filter",
    syncLabelFilter?: string
  ) => {
    const res = await fetch("/api/auth/disconnect", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, action, syncLabelFilter }),
    });
    if (res.ok) {
      const data = await res.json();
      setWorkspace(data);
      showToast(
        action === "update_filter"
          ? "Gmail label filter saved."
          : action === "disconnect"
            ? "Account disconnected."
            : "Demo sync re-enabled."
      );
    }
  };

  const pendingCount = workspace.emails.filter((e) => e.status === "pending").length;
  const openTaskCount = workspace.tasks.filter((t) => t.status === "open").length;
  const liveConnectedCount = workspace.accounts.filter(
    (a) => a.status === "connected"
  ).length;

  const navItems: Array<{
    id: TabId;
    label: string;
    icon: typeof LayoutDashboard;
    badge?: number;
    badgeAccent?: boolean;
  }> = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    {
      id: "triage",
      label: "AI Triage",
      icon: Sparkles,
      badge: pendingCount,
      badgeAccent: pendingCount > 0,
    },
    { id: "tasks", label: "Shared Tasks", icon: CheckSquare, badge: openTaskCount },
    { id: "events", label: "Events & Calendar", icon: Calendar, badge: workspace.events.length },
    { id: "categories", label: "House Binder", icon: FolderKanban },
    {
      id: "automations",
      label: "Automations",
      icon: Zap,
      badge: workspace.automation.backgroundSyncEnabled ? undefined : 0,
    },
    { id: "settings", label: "Accounts & Digest", icon: Settings },
  ];

  return (
    <div className="hearth-shell">
      <aside className="hearth-sidebar" aria-label="Primary navigation">
        <div className="brand-lockup">
          <div className="brand-mark" aria-hidden="true">
            <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
              <defs>
                <linearGradient id="hearthSpark" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#1a73e8" />
                  <stop offset="60%" stopColor="#4285f4" />
                  <stop offset="100%" stopColor="#0d9488" />
                </linearGradient>
              </defs>
              <path
                d="M12 2C12.9 7.8 16.2 11.1 22 12C16.2 12.9 12.9 16.2 12 22C11.1 16.2 7.8 12.9 2 12C7.8 11.1 11.1 7.8 12 2Z"
                fill="url(#hearthSpark)"
              />
            </svg>
          </div>
          <div>
            <div className="brand-title">Hearth</div>
            <div className="brand-sub">{workspace.household.name}</div>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                id={`nav-${item.id}`}
                className={`nav-item ${activeTab === item.id ? "active" : ""}`}
                onClick={() => setActiveTab(item.id)}
              >
                <span className="nav-item-left">
                  <Icon size={17} />
                  {item.label}
                </span>
                {typeof item.badge === "number" && item.badge > 0 && (
                  <span
                    className={`nav-badge ${item.badgeAccent ? "accent" : ""}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-accounts">
          <div className="sidebar-accounts-label">Connected Inboxes</div>
          {workspace.accounts.map((acct) => (
            <div className="acct-mini" key={acct.id}>
              <span className={`status-dot ${acct.status}`} />
              <div className="acct-mini-info">
                <div className="acct-mini-name">
                  {acct.role === "partner_a"
                    ? workspace.household.partnerAName
                    : workspace.household.partnerBName}
                </div>
                <div className="acct-mini-email">{acct.email}</div>
              </div>
            </div>
          ))}
          <button
            type="button"
            className="btn btn-sm"
            style={{ width: "100%", marginTop: 4 }}
            onClick={() => setActiveTab("automations")}
          >
            {workspace.automation.backgroundSyncEnabled
              ? `Auto-Sync · Every ${workspace.automation.syncIntervalMinutes}m`
              : "Auto-Sync Paused"}
          </button>
          {signedInEmail && (
            <form
              action="/api/auth/logout"
              method="POST"
              style={{ marginTop: 6 }}
            >
              <button
                type="submit"
                className="btn btn-sm"
                style={{ width: "100%", justifyContent: "center" }}
                title={`Signed in as ${signedInEmail}`}
              >
                <LogOut size={13} /> Sign out
              </button>
            </form>
          )}
        </div>
      </aside>

      <div className="hearth-main">
        <header className="topbar">
          <div className="topbar-left">
            <h1 className="page-title">{TAB_TITLES[activeTab]}</h1>
            <span
              className={`mode-chip ${
                liveConnectedCount > 0 && !workspace.household.demoMode
                  ? "live"
                  : ""
              }`}
            >
              <span
                className={`status-dot ${
                  liveConnectedCount > 0 && !workspace.household.demoMode
                    ? "connected"
                    : "demo"
                }`}
              />
              {liveConnectedCount > 0 && !workspace.household.demoMode
                ? `${liveConnectedCount}/2 Live Gmail Connected`
                : "Demo Mode"}
            </span>
          </div>

          <div className="topbar-actions">
            <button
              type="button"
              className="btn"
              id="btn-open-paste-modal"
              onClick={() => setPasteModalOpen(true)}
            >
              <Sparkles size={14} /> Paste Email
            </button>
            <button
              type="button"
              className="btn btn-primary"
              id="btn-sync-inboxes"
              disabled={syncing}
              onClick={handleSync}
            >
              <RefreshCw
                size={14}
                style={
                  syncing ? { animation: "spin 1s linear infinite" } : undefined
                }
              />
              {syncing ? "Syncing..." : "Sync Both Inboxes"}
            </button>
          </div>
        </header>

        <nav className="mobile-nav" aria-label="Mobile navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              className={activeTab === item.id ? "active" : ""}
              onClick={() => setActiveTab(item.id)}
            >
              {item.label}
              {typeof item.badge === "number" && item.badge > 0
                ? ` (${item.badge})`
                : ""}
            </button>
          ))}
        </nav>

        <main className="page-content">
          {activeTab === "overview" && (
            <OverviewView
              workspace={workspace}
              onNavigate={(tab) => setActiveTab(tab as TabId)}
              onQuickApproveEmail={handleQuickApprove}
              onToggleTask={handleToggleTask}
              onDismissNudge={handleDismissNudge}
            />
          )}
          {activeTab === "triage" && (
            <TriageView
              workspace={workspace}
              onApprove={handleApproveEmail}
              onDismiss={handleDismissEmail}
              onRestore={handleRestoreEmail}
              onOpenPasteModal={() => setPasteModalOpen(true)}
            />
          )}
          {activeTab === "tasks" && (
            <TasksView
              workspace={workspace}
              onCreateTask={handleCreateTask}
              onUpdateTask={handleUpdateTask}
              onDeleteTask={handleDeleteTask}
            />
          )}
          {activeTab === "events" && (
            <EventsView
              workspace={workspace}
              onCreateEvent={handleCreateEvent}
              onDeleteEvent={handleDeleteEvent}
            />
          )}
          {activeTab === "categories" && <CategoriesView workspace={workspace} />}
          {activeTab === "automations" && (
            <AutomationsView
              workspace={workspace}
              onUpdateAutomation={handleUpdateAutomation}
              onSimulatePush={handleSimulatePush}
              onRenewWatch={handleRenewWatch}
              onResetNudges={handleResetNudges}
              onRunSyncNow={handleSync}
              onEnableBrowserAlerts={handleEnableBrowserAlerts}
            />
          )}
          {activeTab === "settings" && (
            <SettingsView
              workspace={workspace}
              onSaveHousehold={handleSaveHousehold}
              onSaveReminders={handleSaveReminders}
              onSendDigestNow={handleSendDigestNow}
              onAccountAction={handleAccountAction}
            />
          )}
        </main>
      </div>

      {/* Paste / Test AI Email Triage Modal */}
      {pasteModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Paste an email to run AI triage"
        >
          <form className="modal-panel" onSubmit={handlePasteTriage}>
            <div className="card-header" style={{ marginBottom: 0 }}>
              <div>
                <h2 className="card-title">Paste an Email to Triage</h2>
                <p className="card-subtitle">
                  Test how Hearth categorizes any real bill, contractor quote,
                  delivery alert, or invite and extracts tasks &amp; dates.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setPasteModalOpen(false)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor="paste-inbox">Received in Inbox</label>
                <select
                  id="paste-inbox"
                  className="select"
                  value={pasteRole}
                  onChange={(e) => setPasteRole(e.target.value as PartnerRole)}
                >
                  <option value="partner_a">
                    {workspace.household.partnerAName}&apos;s Gmail
                  </option>
                  <option value="partner_b">
                    {workspace.household.partnerBName}&apos;s Gmail
                  </option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="paste-sender">Sender Name</label>
                <input
                  id="paste-sender"
                  className="input"
                  required
                  placeholder="e.g., Bay Area Gutter Pros"
                  value={pasteSender}
                  onChange={(e) => setPasteSender(e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="paste-subject">Subject Line</label>
              <input
                id="paste-subject"
                className="input"
                required
                placeholder="e.g., Confirmed: Gutter Cleaning on Jan 6 at 10:00 AM — $220"
                value={pasteSubject}
                onChange={(e) => setPasteSubject(e.target.value)}
              />
            </div>

            <div className="field">
              <label htmlFor="paste-body">Email Body</label>
              <textarea
                id="paste-body"
                className="textarea"
                rows={5}
                required
                placeholder="Paste email text here (amounts, due dates, tracking numbers, addresses, RSVP deadlines)..."
                value={pasteBody}
                onChange={(e) => setPasteBody(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button
                type="button"
                className="btn"
                onClick={() => setPasteModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={triagingManual}
                id="btn-run-ai-triage"
              >
                <Sparkles size={14} />
                {triagingManual ? "Analyzing..." : "Run AI Triage"}
              </button>
            </div>
          </form>
        </div>
      )}

      {toast && (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
