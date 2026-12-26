export type PartnerRole = "partner_a" | "partner_b";
export type Assignee = PartnerRole | "either";

export type HouseCategory =
  | "bills"
  | "maintenance"
  | "deliveries"
  | "insurance"
  | "events";

export type TriageStatus = "pending" | "approved" | "dismissed";
export type TaskPriority = "low" | "medium" | "high";
export type TaskStatus = "open" | "done";
export type ReminderCadence = "daily" | "weekly" | "off";
export type AutomationTrigger = "cron" | "webhook" | "manual" | "worker";

export interface Household {
  id: string;
  name: string;
  partnerAName: string;
  partnerAEmail: string;
  partnerBName: string;
  partnerBEmail: string;
  demoMode: boolean;
  autoApproveThreshold: number; // 0-100, 100 = always review manually
  updatedAt: string;
}

export interface ConnectedAccount {
  id: string;
  role: PartnerRole;
  email: string;
  displayName: string;
  provider: "gmail";
  status: "connected" | "demo" | "disconnected" | "error";
  syncLabelFilter: string; // empty = all important/primary inbox
  lastSyncedAt: string | null;
  messagesSynced: number;
}

export interface EmailMetadata {
  amount?: string;
  dueDate?: string;
  vendor?: string;
  trackingNumber?: string;
  carrier?: string;
  policyNumber?: string;
  location?: string;
  eventDate?: string;
  eventTime?: string;
  confirmationCode?: string;
  autopay?: boolean;
}

export interface ProposedTask {
  id: string;
  title: string;
  dueDate: string | null;
  assignee: Assignee;
  priority: TaskPriority;
  category: HouseCategory;
  selected: boolean;
}

export interface ProposedEvent {
  id: string;
  title: string;
  date: string; // YYYY-MM-DD
  time: string | null; // e.g. "18:30"
  endTime: string | null;
  location: string | null;
  attendees: Assignee;
  category: HouseCategory;
  selected: boolean;
}

export interface TriagedEmail {
  id: string;
  gmailMessageId: string;
  accountRole: PartnerRole;
  accountEmail: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  snippet: string;
  bodyPreview: string;
  receivedAt: string;
  category: HouseCategory;
  confidence: number; // 0-100
  aiSummary: string;
  aiEngine: "gemini" | "openai" | "smart-rules";
  metadata: EmailMetadata;
  proposedTasks: ProposedTask[];
  proposedEvents: ProposedEvent[];
  status: TriageStatus;
  reviewedAt: string | null;
}

export interface HouseholdTask {
  id: string;
  title: string;
  notes: string;
  category: HouseCategory;
  assignee: Assignee;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: string | null; // YYYY-MM-DD
  amount: string | null;
  sourceEmailId: string | null;
  sourceLabel: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface HouseholdEvent {
  id: string;
  title: string;
  description: string;
  date: string; // YYYY-MM-DD
  time: string | null; // HH:MM
  endTime: string | null;
  location: string | null;
  attendees: Assignee;
  category: HouseCategory;
  rsvpStatus: "confirmed" | "needs_rsvp" | "tentative";
  sourceEmailId: string | null;
  sourceLabel: string | null;
  createdAt: string;
}

export interface ReminderSettings {
  id: string;
  cadence: ReminderCadence;
  dayOfWeek: number; // 0 (Sun) - 6 (Sat) for weekly
  sendHour: number; // 0 - 23
  timezone: string;
  includeOverdueTasks: boolean;
  includeUpcomingEvents: boolean;
  includePendingTriage: boolean;
  includeBillsDue: boolean;
  sendToPartnerA: boolean;
  sendToPartnerB: boolean;
  lastSentAt: string | null;
}

export interface DigestLog {
  id: string;
  sentAt: string;
  cadence: ReminderCadence;
  recipients: string[];
  subject: string;
  summaryText: string;
  deliveryMode: "resend" | "simulated";
  itemCount: number;
}

export interface AutomationSettings {
  id: string;
  backgroundSyncEnabled: boolean;
  syncIntervalMinutes: number; // 5, 15, 30, 60
  gmailPushEnabled: boolean;
  proactiveNudgesEnabled: boolean;
  autoApproveEnabled: boolean;
  browserAlertsEnabled: boolean;
  pubsubTopic: string;
  lastRunAt: string | null;
  nextRunAt: string | null;
  watchExpiresAt: string | null;
}

export interface AutomationRunLog {
  id: string;
  trigger: AutomationTrigger;
  ranAt: string;
  durationMs: number;
  status: "ok" | "skipped" | "error";
  emailsScanned: number;
  emailsImported: number;
  autoApprovedCount: number;
  nudgesCount: number;
  summary: string;
}

export interface ProactiveNudge {
  id: string;
  kind:
    | "autopay_alert"
    | "insurance_deadline"
    | "quote_reply"
    | "delivery_coverage"
    | "triage_backlog"
    | "task_due";
  severity: "urgent" | "heads_up" | "tip";
  title: string;
  detail: string;
  actionLabel: string;
  actionTab: "overview" | "triage" | "tasks" | "events" | "categories" | "automations" | "settings";
}

export interface IntegrationStatus {
  googleOAuthConfigured: boolean;
  aiProvider: "gemini" | "openai" | "smart-rules";
  emailDeliveryConfigured: boolean;
  databaseUrlMode: "local-sqlite" | "remote-libsql";
  gmailPushConfigured: boolean;
  backgroundCronConfigured: boolean;
}

export interface WorkspacePayload {
  household: Household;
  accounts: ConnectedAccount[];
  emails: TriagedEmail[];
  tasks: HouseholdTask[];
  events: HouseholdEvent[];
  reminders: ReminderSettings;
  digestLogs: DigestLog[];
  automation: AutomationSettings;
  automationRuns: AutomationRunLog[];
  nudges: ProactiveNudge[];
  integrations: IntegrationStatus;
}
