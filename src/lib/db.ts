import fs from "node:fs";
import path from "node:path";
import { createClient, type Client, type Row } from "@libsql/client";
import { computeProactiveNudges } from "./nudges";
import { getActiveAiProvider } from "./triage";
import type {
  AutomationRunLog,
  AutomationSettings,
  AutomationTrigger,
  ConnectedAccount,
  DigestLog,
  EmailMetadata,
  HouseCategory,
  Household,
  HouseholdEvent,
  HouseholdTask,
  IntegrationStatus,
  PartnerRole,
  ProposedEvent,
  ProposedTask,
  ReminderSettings,
  TriagedEmail,
  WorkspacePayload,
} from "./types";

let clientInstance: Client | null = null;
let initPromise: Promise<void> | null = null;

function resolveDatabaseUrl(): string {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const dataDir = path.join(process.cwd(), "data");
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return `file:${path.join(dataDir, "hearth.db")}`;
}

export function getDb(): Client {
  if (!clientInstance) {
    const url = resolveDatabaseUrl();
    clientInstance = createClient({
      url,
      authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
    });
  }
  return clientInstance;
}

export async function ensureDbInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = runMigrationsAndSeed().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

async function runMigrationsAndSeed(): Promise<void> {
  const db = getDb();

  await db.batch(
    [
      `CREATE TABLE IF NOT EXISTS households (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        partner_a_name TEXT NOT NULL,
        partner_a_email TEXT NOT NULL,
        partner_b_name TEXT NOT NULL,
        partner_b_email TEXT NOT NULL,
        demo_mode INTEGER NOT NULL DEFAULT 1,
        auto_approve_threshold INTEGER NOT NULL DEFAULT 100,
        updated_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS connected_accounts (
        id TEXT PRIMARY KEY,
        role TEXT NOT NULL UNIQUE,
        email TEXT NOT NULL,
        display_name TEXT NOT NULL,
        provider TEXT NOT NULL DEFAULT 'gmail',
        status TEXT NOT NULL DEFAULT 'demo',
        sync_label_filter TEXT NOT NULL DEFAULT '',
        access_token_enc TEXT,
        refresh_token_enc TEXT,
        token_expires_at TEXT,
        last_synced_at TEXT,
        messages_synced INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS triaged_emails (
        id TEXT PRIMARY KEY,
        gmail_message_id TEXT NOT NULL UNIQUE,
        account_role TEXT NOT NULL,
        account_email TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        snippet TEXT NOT NULL,
        body_preview TEXT NOT NULL,
        received_at TEXT NOT NULL,
        category TEXT NOT NULL,
        confidence INTEGER NOT NULL,
        ai_summary TEXT NOT NULL,
        ai_engine TEXT NOT NULL,
        metadata_json TEXT NOT NULL,
        proposed_tasks_json TEXT NOT NULL,
        proposed_events_json TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'pending',
        reviewed_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL,
        assignee TEXT NOT NULL,
        priority TEXT NOT NULL DEFAULT 'medium',
        status TEXT NOT NULL DEFAULT 'open',
        due_date TEXT,
        amount TEXT,
        source_email_id TEXT,
        source_label TEXT,
        created_at TEXT NOT NULL,
        completed_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        date TEXT NOT NULL,
        time TEXT,
        end_time TEXT,
        location TEXT,
        attendees TEXT NOT NULL DEFAULT 'either',
        category TEXT NOT NULL DEFAULT 'events',
        rsvp_status TEXT NOT NULL DEFAULT 'confirmed',
        source_email_id TEXT,
        source_label TEXT,
        created_at TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS reminder_settings (
        id TEXT PRIMARY KEY,
        cadence TEXT NOT NULL DEFAULT 'daily',
        day_of_week INTEGER NOT NULL DEFAULT 0,
        send_hour INTEGER NOT NULL DEFAULT 8,
        timezone TEXT NOT NULL DEFAULT 'America/Los_Angeles',
        include_overdue_tasks INTEGER NOT NULL DEFAULT 1,
        include_upcoming_events INTEGER NOT NULL DEFAULT 1,
        include_pending_triage INTEGER NOT NULL DEFAULT 1,
        include_bills_due INTEGER NOT NULL DEFAULT 1,
        send_to_partner_a INTEGER NOT NULL DEFAULT 1,
        send_to_partner_b INTEGER NOT NULL DEFAULT 1,
        last_sent_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS digest_logs (
        id TEXT PRIMARY KEY,
        sent_at TEXT NOT NULL,
        cadence TEXT NOT NULL,
        recipients_json TEXT NOT NULL,
        subject TEXT NOT NULL,
        summary_text TEXT NOT NULL,
        delivery_mode TEXT NOT NULL,
        item_count INTEGER NOT NULL DEFAULT 0
      )`,
      `CREATE TABLE IF NOT EXISTS automation_settings (
        id TEXT PRIMARY KEY,
        background_sync_enabled INTEGER NOT NULL DEFAULT 1,
        sync_interval_minutes INTEGER NOT NULL DEFAULT 15,
        gmail_push_enabled INTEGER NOT NULL DEFAULT 1,
        proactive_nudges_enabled INTEGER NOT NULL DEFAULT 1,
        auto_approve_enabled INTEGER NOT NULL DEFAULT 0,
        browser_alerts_enabled INTEGER NOT NULL DEFAULT 0,
        pubsub_topic TEXT NOT NULL DEFAULT 'projects/hearth-home/topics/gmail-push',
        last_run_at TEXT,
        next_run_at TEXT,
        watch_expires_at TEXT
      )`,
      `CREATE TABLE IF NOT EXISTS automation_runs (
        id TEXT PRIMARY KEY,
        trigger TEXT NOT NULL,
        ran_at TEXT NOT NULL,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'ok',
        emails_scanned INTEGER NOT NULL DEFAULT 0,
        emails_imported INTEGER NOT NULL DEFAULT 0,
        auto_approved_count INTEGER NOT NULL DEFAULT 0,
        nudges_count INTEGER NOT NULL DEFAULT 0,
        summary TEXT NOT NULL
      )`,
      `CREATE TABLE IF NOT EXISTS dismissed_nudges (
        id TEXT PRIMARY KEY,
        dismissed_at TEXT NOT NULL
      )`,
    ],
    "write"
  );

  // Ensure automation_settings row always exists (supports upgrading existing DBs)
  const existingAuto = await db.execute(
    "SELECT id FROM automation_settings WHERE id = 'default'"
  );
  if (existingAuto.rows.length === 0) {
    const nowMs = Date.now();
    const lastRunIso = new Date(nowMs - 8 * 60 * 1000).toISOString();
    const nextRunIso = new Date(nowMs + 7 * 60 * 1000).toISOString();
    const watchExpIso = new Date(nowMs + 6 * 24 * 60 * 60 * 1000).toISOString();
    await db.batch(
      [
        {
          sql: `INSERT INTO automation_settings (
            id, background_sync_enabled, sync_interval_minutes, gmail_push_enabled,
            proactive_nudges_enabled, auto_approve_enabled, browser_alerts_enabled,
            pubsub_topic, last_run_at, next_run_at, watch_expires_at
          ) VALUES ('default', 1, 15, 1, 1, 0, 0, ?, ?, ?, ?)`,
          args: [
            process.env.GMAIL_PUBSUB_TOPIC ||
              "projects/hearth-home/topics/gmail-push",
            lastRunIso,
            nextRunIso,
            watchExpIso,
          ],
        },
        {
          sql: `INSERT INTO automation_runs (
            id, trigger, ran_at, duration_ms, status, emails_scanned,
            emails_imported, auto_approved_count, nudges_count, summary
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            "run_seed_1",
            "cron",
            lastRunIso,
            840,
            "ok",
            14,
            1,
            0,
            4,
            "Scheduled background sweep checked both Gmail inboxes, flagged 1 paused autopay bill, and refreshed 4 proactive nudges.",
          ],
        },
        {
          sql: `INSERT INTO automation_runs (
            id, trigger, ran_at, duration_ms, status, emails_scanned,
            emails_imported, auto_approved_count, nudges_count, summary
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          args: [
            "run_seed_2",
            "webhook",
            new Date(nowMs - 42 * 60 * 1000).toISOString(),
            410,
            "ok",
            1,
            1,
            0,
            3,
            "Real-time Gmail push arrived for Oakridge Plumbing quote #4419 — extracted 2 tasks & 1 calendar slot.",
          ],
        },
      ],
      "write"
    );
  }

  const existing = await db.execute(
    "SELECT id FROM households WHERE id = 'default'"
  );
  if (existing.rows.length > 0) return;

  const now = new Date().toISOString();

  await db.batch(
    [
      {
        sql: `INSERT INTO households (
          id, name, partner_a_name, partner_a_email, partner_b_name, partner_b_email,
          demo_mode, auto_approve_threshold, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          "default",
          "The Rivera Home",
          "Maya",
          "maya.rivera@gmail.com",
          "David",
          "david.rivera@gmail.com",
          1,
          100,
          now,
        ],
      },
      {
        sql: `INSERT INTO connected_accounts (
          id, role, email, display_name, provider, status, sync_label_filter, last_synced_at, messages_synced
        ) VALUES (?, ?, ?, ?, 'gmail', 'demo', '', ?, ?)`,
        args: [
          "acct_partner_a",
          "partner_a",
          "maya.rivera@gmail.com",
          "Maya Rivera",
          "2026-12-26T04:45:00Z",
          42,
        ],
      },
      {
        sql: `INSERT INTO connected_accounts (
          id, role, email, display_name, provider, status, sync_label_filter, last_synced_at, messages_synced
        ) VALUES (?, ?, ?, ?, 'gmail', 'demo', '', ?, ?)`,
        args: [
          "acct_partner_b",
          "partner_b",
          "david.rivera@gmail.com",
          "David Rivera",
          "2026-12-26T04:45:00Z",
          36,
        ],
      },
      {
        sql: `INSERT INTO reminder_settings (
          id, cadence, day_of_week, send_hour, timezone,
          include_overdue_tasks, include_upcoming_events, include_pending_triage,
          include_bills_due, send_to_partner_a, send_to_partner_b, last_sent_at
        ) VALUES ('default', 'daily', 0, 8, 'America/Los_Angeles', 1, 1, 1, 1, 1, 1, ?)`,
        args: ["2026-12-25T16:00:00Z"],
      },
      {
        sql: `INSERT INTO digest_logs (
          id, sent_at, cadence, recipients_json, subject, summary_text, delivery_mode, item_count
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          "dig_seed_1",
          "2026-12-25T16:00:00Z",
          "daily",
          JSON.stringify(["maya.rivera@gmail.com", "david.rivera@gmail.com"]),
          "Hearth Morning Brief — 3 emails to review, 5 open tasks",
          "Sent daily household brief covering 3 pending AI triage emails, 5 open tasks, and 4 upcoming events.",
          "simulated",
          12,
        ],
      },
    ],
    "write"
  );

  // Seed realistic triaged emails (3 pending review, 4 already approved)
  const seedEmails: Array<{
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
    confidence: number;
    aiSummary: string;
    metadata: EmailMetadata;
    proposedTasks: ProposedTask[];
    proposedEvents: ProposedEvent[];
    status: "pending" | "approved";
    reviewedAt: string | null;
  }> = [
    {
      id: "em_pge_dec",
      gmailMessageId: "gmail_seed_001",
      accountRole: "partner_a",
      accountEmail: "maya.rivera@gmail.com",
      senderName: "Pacific Gas & Electric",
      senderEmail: "billing@pge.com",
      subject: "Your December Energy Statement is Ready — $184.50 due Dec 30",
      snippet:
        "Statement balance $184.50 (up 14% from November due to heating). Manual payment due by December 30, 2026.",
      bodyPreview:
        "Hello Maya, your monthly residential gas & electric bill for 742 Cedar Grove Ave is ready. Total amount due: $184.50 by December 30, 2026. Autopay is currently paused after card renewal.",
      receivedAt: "2026-12-26T02:20:00Z",
      category: "bills",
      confidence: 97,
      aiSummary:
        "PG&E December bill is $184.50 due Dec 30. Autopay is paused following card renewal, so it needs manual payment and updated card info.",
      metadata: {
        vendor: "Pacific Gas & Electric",
        amount: "$184.50",
        dueDate: "2026-12-30",
        autopay: false,
      },
      proposedTasks: [
        {
          id: "pt_seed_1",
          title: "Pay PG&E December bill ($184.50) & re-enable autopay",
          dueDate: "2026-12-29",
          assignee: "partner_a",
          priority: "high",
          category: "bills",
          selected: true,
        },
      ],
      proposedEvents: [],
      status: "pending",
      reviewedAt: null,
    },
    {
      id: "em_plumber_quote",
      gmailMessageId: "gmail_seed_002",
      accountRole: "partner_b",
      accountEmail: "david.rivera@gmail.com",
      senderName: "Oakridge Plumbing & Drain",
      senderEmail: "estimates@oakridgeplumbing.com",
      subject: "Estimate #4419: Kitchen Under-Sink Valve & Disposal Replacement",
      snippet:
        "Attached estimate for $385.00. We have an opening Tuesday Dec 29 between 9:00 AM and 11:30 AM.",
      bodyPreview:
        "Hi David, thanks for sending photos of the slow shutoff leak. Our flat-rate quote for replacing the dual shutoff valve and installing the new disposal is $385.00 including parts. Reply to lock in Tuesday, December 29 at 9:00 AM.",
      receivedAt: "2026-12-25T21:10:00Z",
      category: "maintenance",
      confidence: 95,
      aiSummary:
        "Oakridge Plumbing quoted $385 for the kitchen shutoff valve and disposal replacement, with an appointment slot open Tue Dec 29 (9:00–11:30 AM).",
      metadata: {
        vendor: "Oakridge Plumbing & Drain",
        amount: "$385.00",
        eventDate: "2026-12-29",
        eventTime: "09:00",
        confirmationCode: "EST-4419",
      },
      proposedTasks: [
        {
          id: "pt_seed_2",
          title: "Reply to Oakridge Plumbing to confirm $385 quote",
          dueDate: "2026-12-27",
          assignee: "partner_b",
          priority: "high",
          category: "maintenance",
          selected: true,
        },
        {
          id: "pt_seed_3",
          title: "Clear out under-sink cabinet before plumber arrives",
          dueDate: "2026-12-28",
          assignee: "either",
          priority: "low",
          category: "maintenance",
          selected: true,
        },
      ],
      proposedEvents: [
        {
          id: "pe_seed_1",
          title: "Oakridge Plumbing — Kitchen Valve & Disposal",
          date: "2026-12-29",
          time: "09:00",
          endTime: "11:30",
          location: "Home (Kitchen)",
          attendees: "partner_b",
          category: "maintenance",
          selected: true,
        },
      ],
      status: "pending",
      reviewedAt: null,
    },
    {
      id: "em_insurance_renewal",
      gmailMessageId: "gmail_seed_003",
      accountRole: "partner_a",
      accountEmail: "maya.rivera@gmail.com",
      senderName: "Chubb Homeowners Insurance",
      senderEmail: "renewals@chubb.com",
      subject: "Action Needed: Homeowners Policy #HO-49281 Renewal & Roof Photo",
      snippet:
        "Annual renewal ($1,920/yr) takes effect Jan 5, 2027. Submit updated roof inspection photo by Jan 2 to keep your 8% discount.",
      bodyPreview:
        "Dear Maya & David Rivera, your annual homeowners renewal packet for Policy #HO-49281 is available. To preserve your $154 safe-roof discount before January 5, please upload your recent roof maintenance receipt or photo by January 2, 2027.",
      receivedAt: "2026-12-25T14:05:00Z",
      category: "insurance",
      confidence: 96,
      aiSummary:
        "Homeowners policy #HO-49281 renews Jan 5 ($1,920/yr). Upload roof maintenance documentation by Jan 2 to keep the 8% discount.",
      metadata: {
        vendor: "Chubb Homeowners",
        amount: "$1,920.00/yr",
        dueDate: "2027-01-02",
        policyNumber: "HO-49281",
      },
      proposedTasks: [
        {
          id: "pt_seed_4",
          title: "Upload roof receipt to Chubb portal for 8% renewal discount",
          dueDate: "2027-01-01",
          assignee: "either",
          priority: "high",
          category: "insurance",
          selected: true,
        },
      ],
      proposedEvents: [],
      status: "pending",
      reviewedAt: null,
    },
    {
      id: "em_nye_party",
      gmailMessageId: "gmail_seed_004",
      accountRole: "partner_a",
      accountEmail: "maya.rivera@gmail.com",
      senderName: "Hannah & Marcus Chen",
      senderEmail: "hannah.chen@gmail.com",
      subject: "You're Invited: New Year's Eve Fireside Toast & Appetizers",
      snippet:
        "Join us Thursday Dec 31 at 7:00 PM at 1120 Laurel Terrace! Bringing sparkling cider or a side is welcome.",
      bodyPreview:
        "We're ringing in 2027 with fireside snacks and drinks at our place on Thursday, Dec 31 from 7:00 PM to 12:30 AM. Location: 1120 Laurel Terrace.",
      receivedAt: "2026-12-24T18:30:00Z",
      category: "events",
      confidence: 94,
      aiSummary:
        "NYE gathering at Hannah & Marcus's home on Thu Dec 31, 7:00 PM–12:30 AM. Bring sparkling cider or an appetizer.",
      metadata: {
        vendor: "Hannah & Marcus Chen",
        eventDate: "2026-12-31",
        eventTime: "19:00",
        location: "1120 Laurel Terrace",
      },
      proposedTasks: [],
      proposedEvents: [],
      status: "approved",
      reviewedAt: "2026-12-24T20:10:00Z",
    },
    {
      id: "em_crate_delivery",
      gmailMessageId: "gmail_seed_005",
      accountRole: "partner_b",
      accountEmail: "david.rivera@gmail.com",
      senderName: "Crate & Barrel Freight",
      senderEmail: "delivery@crateandbarrel.com",
      subject: "Scheduled White-Glove Delivery: Dining Room Credenza",
      snippet:
        "Your credenza delivery window is Monday, Dec 28 between 1:00 PM – 4:00 PM. Adult signature required.",
      bodyPreview:
        "Order #CB-77310 is scheduled for white-glove delivery on Monday, December 28, 2026 (1:00 PM – 4:00 PM). Please clear entryway and dining wall prior to arrival.",
      receivedAt: "2026-12-23T15:12:00Z",
      category: "deliveries",
      confidence: 96,
      aiSummary:
        "Dining room credenza white-glove delivery arrives Mon Dec 28 (1:00–4:00 PM). Someone must be home to sign and inspect.",
      metadata: {
        vendor: "Crate & Barrel",
        carrier: "Freight White-Glove",
        trackingNumber: "TRK-CB77310",
        eventDate: "2026-12-28",
        eventTime: "13:00",
      },
      proposedTasks: [],
      proposedEvents: [],
      status: "approved",
      reviewedAt: "2026-12-23T16:40:00Z",
    },
    {
      id: "em_water_bill",
      gmailMessageId: "gmail_seed_006",
      accountRole: "partner_b",
      accountEmail: "david.rivera@gmail.com",
      senderName: "East Bay Municipal Utility",
      senderEmail: "ebmud@ebmud.com",
      subject: "Bi-Monthly Water & Sewer Bill — $142.80 (Autopay Jan 4)",
      snippet:
        "Statement #88219 for $142.80 is scheduled for automatic withdrawal on Jan 4, 2027.",
      bodyPreview:
        "Your bi-monthly water service statement for $142.80 is ready. Autopay is active and scheduled to process on January 4, 2027.",
      receivedAt: "2026-12-22T14:00:00Z",
      category: "bills",
      confidence: 95,
      aiSummary:
        "Bi-monthly water & sewer bill is $142.80 with autopay scheduled for Jan 4.",
      metadata: {
        vendor: "East Bay Municipal Utility",
        amount: "$142.80",
        dueDate: "2027-01-04",
        autopay: true,
      },
      proposedTasks: [],
      proposedEvents: [],
      status: "approved",
      reviewedAt: "2026-12-22T18:00:00Z",
    },
    {
      id: "em_family_brunch",
      gmailMessageId: "gmail_seed_007",
      accountRole: "partner_a",
      accountEmail: "maya.rivera@gmail.com",
      senderName: "OpenTable Reservations",
      senderEmail: "confirmations@opentable.com",
      subject: "Confirmed: New Year's Day Brunch at Sunnyside Bistro (4 guests)",
      snippet:
        "Friday, Jan 1 at 10:30 AM — Reservation #OT-5291 for 4 guests under Maya Rivera.",
      bodyPreview:
        "Your table for 4 at Sunnyside Bistro (280 Oak St) is confirmed for Friday, January 1, 2027 at 10:30 AM. Confirmation #OT-5291.",
      receivedAt: "2026-12-21T19:45:00Z",
      category: "events",
      confidence: 98,
      aiSummary:
        "Confirmed brunch reservation for 4 at Sunnyside Bistro on Fri Jan 1 at 10:30 AM (Confirmation #OT-5291).",
      metadata: {
        vendor: "Sunnyside Bistro",
        eventDate: "2027-01-01",
        eventTime: "10:30",
        location: "280 Oak St",
        confirmationCode: "OT-5291",
      },
      proposedTasks: [],
      proposedEvents: [],
      status: "approved",
      reviewedAt: "2026-12-21T20:05:00Z",
    },
  ];

  for (const em of seedEmails) {
    await db.execute({
      sql: `INSERT INTO triaged_emails (
        id, gmail_message_id, account_role, account_email, sender_name, sender_email,
        subject, snippet, body_preview, received_at, category, confidence, ai_summary,
        ai_engine, metadata_json, proposed_tasks_json, proposed_events_json, status, reviewed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'smart-rules', ?, ?, ?, ?, ?)`,
      args: [
        em.id,
        em.gmailMessageId,
        em.accountRole,
        em.accountEmail,
        em.senderName,
        em.senderEmail,
        em.subject,
        em.snippet,
        em.bodyPreview,
        em.receivedAt,
        em.category,
        em.confidence,
        em.aiSummary,
        JSON.stringify(em.metadata),
        JSON.stringify(em.proposedTasks),
        JSON.stringify(em.proposedEvents),
        em.status,
        em.reviewedAt,
      ],
    });
  }

  const seedTasks = [
    {
      id: "tsk_1",
      title: "Clear dining wall & entryway for Crate & Barrel credenza delivery",
      notes: "Delivery window is 1:00–4:00 PM Monday. Adult signature required.",
      category: "deliveries",
      assignee: "partner_b",
      priority: "high",
      status: "open",
      dueDate: "2026-12-27",
      amount: null,
      sourceEmailId: "em_crate_delivery",
      sourceLabel: "Crate & Barrel Freight (David's Gmail)",
      createdAt: "2026-12-23T16:40:00Z",
      completedAt: null,
    },
    {
      id: "tsk_2",
      title: "Pick up sparkling cider & brie platter for Hannah & Marcus's NYE",
      notes: "Check if Trader Joe's has spiced cider too.",
      category: "events",
      assignee: "partner_a",
      priority: "medium",
      status: "open",
      dueDate: "2026-12-30",
      amount: null,
      sourceEmailId: "em_nye_party",
      sourceLabel: "Hannah & Marcus Chen (Maya's Gmail)",
      createdAt: "2026-12-24T20:10:00Z",
      completedAt: null,
    },
    {
      id: "tsk_3",
      title: "Verify EBMUD water autopay clears from joint checking ($142.80)",
      notes: "Scheduled withdrawal on Jan 4.",
      category: "bills",
      assignee: "either",
      priority: "low",
      status: "open",
      dueDate: "2027-01-04",
      amount: "$142.80",
      sourceEmailId: "em_water_bill",
      sourceLabel: "East Bay Municipal Utility (David's Gmail)",
      createdAt: "2026-12-22T18:00:00Z",
      completedAt: null,
    },
    {
      id: "tsk_4",
      title: "Confirm parents' dietary notes for New Year's brunch at Sunnyside",
      notes: "Table for 4 under Maya Rivera, Confirmation #OT-5291.",
      category: "events",
      assignee: "partner_a",
      priority: "low",
      status: "open",
      dueDate: "2026-12-30",
      amount: null,
      sourceEmailId: "em_family_brunch",
      sourceLabel: "OpenTable (Maya's Gmail)",
      createdAt: "2026-12-21T20:05:00Z",
      completedAt: null,
    },
    {
      id: "tsk_5",
      title: "Replace porch motion-sensor floodlight bulb",
      notes: "Need PAR38 warm white outdoor LED bulb from garage shelf.",
      category: "maintenance",
      assignee: "partner_b",
      priority: "medium",
      status: "open",
      dueDate: "2026-12-28",
      amount: null,
      sourceEmailId: null,
      sourceLabel: "Added manually",
      createdAt: "2026-12-24T09:15:00Z",
      completedAt: null,
    },
    {
      id: "tsk_6",
      title: "File annual HOA architectural approval letter in home binder",
      notes: "Back deck pergola approved through 2027.",
      category: "insurance",
      assignee: "either",
      priority: "low",
      status: "done",
      dueDate: "2026-12-18",
      amount: null,
      sourceEmailId: null,
      sourceLabel: "Added manually",
      createdAt: "2026-12-15T15:00:00Z",
      completedAt: "2026-12-18T11:30:00Z",
    },
  ];

  for (const t of seedTasks) {
    await db.execute({
      sql: `INSERT INTO tasks (
        id, title, notes, category, assignee, priority, status, due_date, amount,
        source_email_id, source_label, created_at, completed_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        t.id,
        t.title,
        t.notes,
        t.category,
        t.assignee,
        t.priority,
        t.status,
        t.dueDate,
        t.amount,
        t.sourceEmailId,
        t.sourceLabel,
        t.createdAt,
        t.completedAt,
      ],
    });
  }

  const seedEvents = [
    {
      id: "evt_1",
      title: "Crate & Barrel Credenza Delivery",
      description:
        "White-glove freight delivery window (Order #CB-77310). Adult signature required.",
      date: "2026-12-28",
      time: "13:00",
      endTime: "16:00",
      location: "Home (Dining Room)",
      attendees: "partner_b",
      category: "deliveries",
      rsvpStatus: "confirmed",
      sourceEmailId: "em_crate_delivery",
      sourceLabel: "Crate & Barrel Freight",
      createdAt: "2026-12-23T16:40:00Z",
    },
    {
      id: "evt_2",
      title: "NYE Fireside Toast & Appetizers",
      description:
        "Hosted by Hannah & Marcus Chen. Bring sparkling cider or an appetizer.",
      date: "2026-12-31",
      time: "19:00",
      endTime: "23:30",
      location: "1120 Laurel Terrace",
      attendees: "either",
      category: "events",
      rsvpStatus: "confirmed",
      sourceEmailId: "em_nye_party",
      sourceLabel: "Hannah & Marcus Chen",
      createdAt: "2026-12-24T20:10:00Z",
    },
    {
      id: "evt_3",
      title: "New Year's Day Brunch (4 guests)",
      description:
        "OpenTable reservation #OT-5291 under Maya Rivera with Maya's parents.",
      date: "2027-01-01",
      time: "10:30",
      endTime: "12:30",
      location: "Sunnyside Bistro, 280 Oak St",
      attendees: "either",
      category: "events",
      rsvpStatus: "confirmed",
      sourceEmailId: "em_family_brunch",
      sourceLabel: "OpenTable",
      createdAt: "2026-12-21T20:05:00Z",
    },
  ];

  for (const ev of seedEvents) {
    await db.execute({
      sql: `INSERT INTO events (
        id, title, description, date, time, end_time, location, attendees, category,
        rsvp_status, source_email_id, source_label, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        ev.id,
        ev.title,
        ev.description,
        ev.date,
        ev.time,
        ev.endTime,
        ev.location,
        ev.attendees,
        ev.category,
        ev.rsvpStatus,
        ev.sourceEmailId,
        ev.sourceLabel,
        ev.createdAt,
      ],
    });
  }
}

function rowToHousehold(row: Row): Household {
  return {
    id: String(row.id),
    name: String(row.name),
    partnerAName: String(row.partner_a_name),
    partnerAEmail: String(row.partner_a_email),
    partnerBName: String(row.partner_b_name),
    partnerBEmail: String(row.partner_b_email),
    demoMode: Number(row.demo_mode) === 1,
    autoApproveThreshold: Number(row.auto_approve_threshold),
    updatedAt: String(row.updated_at),
  };
}

function rowToAccount(row: Row): ConnectedAccount {
  return {
    id: String(row.id),
    role: String(row.role) as PartnerRole,
    email: String(row.email),
    displayName: String(row.display_name),
    provider: "gmail",
    status: String(row.status) as ConnectedAccount["status"],
    syncLabelFilter: String(row.sync_label_filter || ""),
    lastSyncedAt: row.last_synced_at ? String(row.last_synced_at) : null,
    messagesSynced: Number(row.messages_synced || 0),
  };
}

function rowToEmail(row: Row): TriagedEmail {
  return {
    id: String(row.id),
    gmailMessageId: String(row.gmail_message_id),
    accountRole: String(row.account_role) as PartnerRole,
    accountEmail: String(row.account_email),
    senderName: String(row.sender_name),
    senderEmail: String(row.sender_email),
    subject: String(row.subject),
    snippet: String(row.snippet),
    bodyPreview: String(row.body_preview),
    receivedAt: String(row.received_at),
    category: String(row.category) as HouseCategory,
    confidence: Number(row.confidence),
    aiSummary: String(row.ai_summary),
    aiEngine: String(row.ai_engine) as TriagedEmail["aiEngine"],
    metadata: JSON.parse(String(row.metadata_json || "{}")),
    proposedTasks: JSON.parse(String(row.proposed_tasks_json || "[]")),
    proposedEvents: JSON.parse(String(row.proposed_events_json || "[]")),
    status: String(row.status) as TriagedEmail["status"],
    reviewedAt: row.reviewed_at ? String(row.reviewed_at) : null,
  };
}

function rowToTask(row: Row): HouseholdTask {
  return {
    id: String(row.id),
    title: String(row.title),
    notes: String(row.notes || ""),
    category: String(row.category) as HouseCategory,
    assignee: String(row.assignee) as HouseholdTask["assignee"],
    priority: String(row.priority) as HouseholdTask["priority"],
    status: String(row.status) as HouseholdTask["status"],
    dueDate: row.due_date ? String(row.due_date) : null,
    amount: row.amount ? String(row.amount) : null,
    sourceEmailId: row.source_email_id ? String(row.source_email_id) : null,
    sourceLabel: row.source_label ? String(row.source_label) : null,
    createdAt: String(row.created_at),
    completedAt: row.completed_at ? String(row.completed_at) : null,
  };
}

function rowToEvent(row: Row): HouseholdEvent {
  return {
    id: String(row.id),
    title: String(row.title),
    description: String(row.description || ""),
    date: String(row.date),
    time: row.time ? String(row.time) : null,
    endTime: row.end_time ? String(row.end_time) : null,
    location: row.location ? String(row.location) : null,
    attendees: String(row.attendees) as HouseholdEvent["attendees"],
    category: String(row.category) as HouseCategory,
    rsvpStatus: String(row.rsvp_status) as HouseholdEvent["rsvpStatus"],
    sourceEmailId: row.source_email_id ? String(row.source_email_id) : null,
    sourceLabel: row.source_label ? String(row.source_label) : null,
    createdAt: String(row.created_at),
  };
}

function rowToReminders(row: Row): ReminderSettings {
  return {
    id: String(row.id),
    cadence: String(row.cadence) as ReminderSettings["cadence"],
    dayOfWeek: Number(row.day_of_week),
    sendHour: Number(row.send_hour),
    timezone: String(row.timezone),
    includeOverdueTasks: Number(row.include_overdue_tasks) === 1,
    includeUpcomingEvents: Number(row.include_upcoming_events) === 1,
    includePendingTriage: Number(row.include_pending_triage) === 1,
    includeBillsDue: Number(row.include_bills_due) === 1,
    sendToPartnerA: Number(row.send_to_partner_a) === 1,
    sendToPartnerB: Number(row.send_to_partner_b) === 1,
    lastSentAt: row.last_sent_at ? String(row.last_sent_at) : null,
  };
}

function rowToDigestLog(row: Row): DigestLog {
  return {
    id: String(row.id),
    sentAt: String(row.sent_at),
    cadence: String(row.cadence) as DigestLog["cadence"],
    recipients: JSON.parse(String(row.recipients_json || "[]")),
    subject: String(row.subject),
    summaryText: String(row.summary_text),
    deliveryMode: String(row.delivery_mode) as DigestLog["deliveryMode"],
    itemCount: Number(row.item_count || 0),
  };
}

function rowToAutomationSettings(row: Row): AutomationSettings {
  return {
    id: String(row.id),
    backgroundSyncEnabled: Number(row.background_sync_enabled) === 1,
    syncIntervalMinutes: Number(row.sync_interval_minutes || 15),
    gmailPushEnabled: Number(row.gmail_push_enabled) === 1,
    proactiveNudgesEnabled: Number(row.proactive_nudges_enabled) === 1,
    autoApproveEnabled: Number(row.auto_approve_enabled) === 1,
    browserAlertsEnabled: Number(row.browser_alerts_enabled) === 1,
    pubsubTopic: String(row.pubsub_topic || ""),
    lastRunAt: row.last_run_at ? String(row.last_run_at) : null,
    nextRunAt: row.next_run_at ? String(row.next_run_at) : null,
    watchExpiresAt: row.watch_expires_at ? String(row.watch_expires_at) : null,
  };
}

function rowToAutomationRun(row: Row): AutomationRunLog {
  return {
    id: String(row.id),
    trigger: String(row.trigger) as AutomationTrigger,
    ranAt: String(row.ran_at),
    durationMs: Number(row.duration_ms || 0),
    status: String(row.status) as AutomationRunLog["status"],
    emailsScanned: Number(row.emails_scanned || 0),
    emailsImported: Number(row.emails_imported || 0),
    autoApprovedCount: Number(row.auto_approved_count || 0),
    nudgesCount: Number(row.nudges_count || 0),
    summary: String(row.summary),
  };
}

export function getIntegrationStatus(): IntegrationStatus {
  const googleOAuthConfigured = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET
  );
  const emailDeliveryConfigured = Boolean(
    process.env.RESEND_API_KEY && process.env.DIGEST_FROM_EMAIL
  );
  const databaseUrlMode = process.env.DATABASE_URL?.startsWith("libsql://")
    ? "remote-libsql"
    : "local-sqlite";
  return {
    googleOAuthConfigured,
    aiProvider: getActiveAiProvider(),
    emailDeliveryConfigured,
    databaseUrlMode,
    gmailPushConfigured: Boolean(process.env.GMAIL_PUBSUB_TOPIC),
    backgroundCronConfigured: Boolean(process.env.CRON_SECRET),
  };
}

export async function loadWorkspace(): Promise<WorkspacePayload> {
  await ensureDbInitialized();
  const db = getDb();

  const [
    householdRes,
    accountsRes,
    emailsRes,
    tasksRes,
    eventsRes,
    remindersRes,
    logsRes,
    autoSettingsRes,
    autoRunsRes,
    dismissedRes,
  ] = await Promise.all([
    db.execute("SELECT * FROM households WHERE id = 'default'"),
    db.execute("SELECT * FROM connected_accounts ORDER BY role ASC"),
    db.execute("SELECT * FROM triaged_emails ORDER BY received_at DESC"),
    db.execute(
      "SELECT * FROM tasks ORDER BY CASE WHEN status = 'open' THEN 0 ELSE 1 END, COALESCE(due_date, '9999-12-31') ASC, created_at DESC"
    ),
    db.execute(
      "SELECT * FROM events ORDER BY date ASC, COALESCE(time, '23:59') ASC"
    ),
    db.execute("SELECT * FROM reminder_settings WHERE id = 'default'"),
    db.execute("SELECT * FROM digest_logs ORDER BY sent_at DESC LIMIT 12"),
    db.execute("SELECT * FROM automation_settings WHERE id = 'default'"),
    db.execute("SELECT * FROM automation_runs ORDER BY ran_at DESC LIMIT 15"),
    db.execute("SELECT id FROM dismissed_nudges"),
  ]);

  const household = rowToHousehold(householdRes.rows[0]);
  const emails = emailsRes.rows.map(rowToEmail);
  const tasks = tasksRes.rows.map(rowToTask);
  const events = eventsRes.rows.map(rowToEvent);
  const automation = rowToAutomationSettings(autoSettingsRes.rows[0]);
  const dismissedIds = new Set(dismissedRes.rows.map((r) => String(r.id)));

  const nudges = automation.proactiveNudgesEnabled
    ? computeProactiveNudges({
        household,
        emails,
        tasks,
        events,
        dismissedIds,
      })
    : [];

  return {
    household,
    accounts: accountsRes.rows.map(rowToAccount),
    emails,
    tasks,
    events,
    reminders: rowToReminders(remindersRes.rows[0]),
    digestLogs: logsRes.rows.map(rowToDigestLog),
    automation,
    automationRuns: autoRunsRes.rows.map(rowToAutomationRun),
    nudges,
    integrations: getIntegrationStatus(),
  };
}
