import crypto from "node:crypto";
import type {
  Assignee,
  EmailMetadata,
  HouseCategory,
  PartnerRole,
  ProposedEvent,
  ProposedTask,
  TaskPriority,
} from "./types";

export interface RawEmailInput {
  gmailMessageId?: string;
  accountRole: PartnerRole;
  accountEmail: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  body: string;
  receivedAt?: string;
}

export interface TriageResult {
  isHouseholdRelevant: boolean;
  category: HouseCategory;
  confidence: number;
  aiSummary: string;
  aiEngine: "gemini" | "openai" | "smart-rules";
  metadata: EmailMetadata;
  proposedTasks: ProposedTask[];
  proposedEvents: ProposedEvent[];
}

export function getActiveAiProvider(): "gemini" | "openai" | "smart-rules" {
  if (process.env.GEMINI_API_KEY) return "gemini";
  if (process.env.OPENAI_API_KEY) return "openai";
  return "smart-rules";
}

function buildPrompt(
  email: RawEmailInput,
  partnerAName: string,
  partnerBName: string
): string {
  const today = new Date().toISOString().slice(0, 10);
  return `You are Hearth, an AI household assistant for a married couple (${partnerAName} = partner_a, ${partnerBName} = partner_b).
Today's date is ${today}.

Analyze the following email received in ${email.accountRole === "partner_a" ? partnerAName : partnerBName}'s Gmail inbox and return ONLY valid JSON matching this exact shape:
{
  "isHouseholdRelevant": boolean,
  "category": "bills" | "maintenance" | "deliveries" | "insurance" | "events",
  "confidence": number (0-100),
  "aiSummary": string (1-2 clear, concise sentences for the couple),
  "metadata": {
    "amount"?: string,
    "dueDate"?: "YYYY-MM-DD",
    "vendor"?: string,
    "trackingNumber"?: string,
    "carrier"?: string,
    "policyNumber"?: string,
    "location"?: string,
    "eventDate"?: "YYYY-MM-DD",
    "eventTime"?: "HH:MM",
    "confirmationCode"?: string,
    "autopay"?: boolean
  },
  "proposedTasks": [
    {
      "title": string,
      "dueDate": "YYYY-MM-DD" | null,
      "assignee": "partner_a" | "partner_b" | "either",
      "priority": "low" | "medium" | "high",
      "category": "bills" | "maintenance" | "deliveries" | "insurance" | "events"
    }
  ],
  "proposedEvents": [
    {
      "title": string,
      "date": "YYYY-MM-DD",
      "time": "HH:MM" | null,
      "endTime": "HH:MM" | null,
      "location": string | null,
      "attendees": "partner_a" | "partner_b" | "either",
      "category": "bills" | "maintenance" | "deliveries" | "insurance" | "events"
    }
  ]
}

Email details:
From: ${email.senderName} <${email.senderEmail}>
Subject: ${email.subject}
Received: ${email.receivedAt || new Date().toISOString()}
Body:
${email.body.slice(0, 3500)}`;
}

function normalizeCategory(val: unknown): HouseCategory {
  const allowed: HouseCategory[] = [
    "bills",
    "maintenance",
    "deliveries",
    "insurance",
    "events",
  ];
  if (typeof val === "string" && allowed.includes(val as HouseCategory)) {
    return val as HouseCategory;
  }
  return "events";
}

function normalizeAssignee(val: unknown, fallback: Assignee): Assignee {
  if (val === "partner_a" || val === "partner_b" || val === "either") {
    return val;
  }
  return fallback;
}

function normalizePriority(val: unknown): TaskPriority {
  if (val === "low" || val === "medium" || val === "high") return val;
  return "medium";
}

function hydrateStructuredResult(
  parsed: Record<string, unknown>,
  engine: "gemini" | "openai",
  fallbackRole: PartnerRole
): TriageResult {
  const category = normalizeCategory(parsed.category);
  const rawTasks = Array.isArray(parsed.proposedTasks)
    ? parsed.proposedTasks
    : [];
  const rawEvents = Array.isArray(parsed.proposedEvents)
    ? parsed.proposedEvents
    : [];

  const proposedTasks: ProposedTask[] = rawTasks.slice(0, 5).map((item) => {
    const t = (item || {}) as Record<string, unknown>;
    return {
      id: `pt_${crypto.randomBytes(4).toString("hex")}`,
      title: String(t.title || "Review household email"),
      dueDate: typeof t.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate) ? t.dueDate : null,
      assignee: normalizeAssignee(t.assignee, fallbackRole),
      priority: normalizePriority(t.priority),
      category: normalizeCategory(t.category || category),
      selected: true,
    };
  });

  const proposedEvents: ProposedEvent[] = rawEvents
    .slice(0, 3)
    .filter((item) => {
      const e = (item || {}) as Record<string, unknown>;
      return typeof e.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(e.date);
    })
    .map((item) => {
      const e = item as Record<string, unknown>;
      return {
        id: `pe_${crypto.randomBytes(4).toString("hex")}`,
        title: String(e.title || "Household Event"),
        date: String(e.date),
        time: typeof e.time === "string" ? e.time : null,
        endTime: typeof e.endTime === "string" ? e.endTime : null,
        location: typeof e.location === "string" ? e.location : null,
        attendees: normalizeAssignee(e.attendees, "either"),
        category: normalizeCategory(e.category || category),
        selected: true,
      };
    });

  return {
    isHouseholdRelevant: parsed.isHouseholdRelevant !== false,
    category,
    confidence: Math.max(
      40,
      Math.min(99, Number(parsed.confidence) || 88)
    ),
    aiSummary:
      typeof parsed.aiSummary === "string" && parsed.aiSummary.trim()
        ? parsed.aiSummary.trim()
        : "Household update extracted from email.",
    aiEngine: engine,
    metadata:
      parsed.metadata && typeof parsed.metadata === "object"
        ? (parsed.metadata as EmailMetadata)
        : {},
    proposedTasks,
    proposedEvents,
  };
}

async function triageWithGemini(
  email: RawEmailInput,
  partnerAName: string,
  partnerBName: string
): Promise<TriageResult | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [
        {
          parts: [{ text: buildPrompt(email, partnerAName, partnerBName) }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) return null;
  const parsed = JSON.parse(text) as Record<string, unknown>;
  return hydrateStructuredResult(parsed, "gemini", email.accountRole);
}

async function triageWithOpenAI(
  email: RawEmailInput,
  partnerAName: string,
  partnerBName: string
): Promise<TriageResult | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const model = process.env.OPENAI_MODEL || "gpt-4o-mini";
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: buildPrompt(email, partnerAName, partnerBName),
        },
      ],
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  if (!text) return null;
  const parsed = JSON.parse(text) as Record<string, unknown>;
  return hydrateStructuredResult(parsed, "openai", email.accountRole);
}

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function parseDateMention(text: string): string | null {
  const isoMatch = text.match(/\b(202\d-\d{2}-\d{2})\b/);
  if (isoMatch) return isoMatch[1];

  const months: Record<string, string> = {
    jan: "01",
    january: "01",
    feb: "02",
    february: "02",
    mar: "03",
    march: "03",
    apr: "04",
    april: "04",
    may: "05",
    jun: "06",
    june: "06",
    jul: "07",
    july: "07",
    aug: "08",
    august: "08",
    sep: "09",
    sept: "09",
    september: "09",
    oct: "10",
    october: "10",
    nov: "11",
    november: "11",
    dec: "12",
    december: "12",
  };
  const m = text.match(
    /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s*(202\d))?\b/i
  );
  if (m) {
    const mon = months[m[1].toLowerCase()];
    const day = m[2].padStart(2, "0");
    const year = m[3] || String(new Date().getFullYear());
    return `${year}-${mon}-${day}`;
  }
  return null;
}

function parseTimeMention(text: string): string | null {
  const m = text.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i);
  if (!m) return null;
  let hour = parseInt(m[1], 10);
  const mins = m[2] || "00";
  const mer = m[3].toLowerCase();
  if (mer === "pm" && hour < 12) hour += 12;
  if (mer === "am" && hour === 12) hour = 0;
  return `${String(hour).padStart(2, "0")}:${mins}`;
}

export function triageWithSmartRules(email: RawEmailInput): TriageResult {
  const combined = `${email.senderName} ${email.senderEmail} ${email.subject} ${email.body}`;
  const lower = combined.toLowerCase();

  let category: HouseCategory = "events";
  let confidence = 84;

  if (
    /insurance|policy|renewal|coverage|homeowners|flood|premium|hoa|property tax|escrow/.test(
      lower
    )
  ) {
    category = "insurance";
    confidence = 92;
  } else if (
    /bill|statement|invoice|amount due|autopay|utility|electric|water|gas|internet|mortgage|balance due/.test(
      lower
    )
  ) {
    category = "bills";
    confidence = 94;
  } else if (
    /plumber|plumbing|hvac|furnace|roof|gutter|electrician|handyman|repair|contractor|estimate|quote|technician|service window|inspection|lawn|pest/.test(
      lower
    )
  ) {
    category = "maintenance";
    confidence = 91;
  } else if (
    /tracking|shipped|delivery|out for delivery|package|ups|fedex|usps|amazon|home depot|wayfair|freight|signature required/.test(
      lower
    )
  ) {
    category = "deliveries";
    confidence = 93;
  } else if (
    /rsvp|party|dinner|flight|hotel|reservation|tickets|concert|wedding|birthday|school|recital|brunch|invitation|calendar/.test(
      lower
    )
  ) {
    category = "events";
    confidence = 90;
  }

  const amountMatch = combined.match(/\$[\d,]+(?:\.\d{2})?/);
  const trackingMatch = combined.match(
    /\b(1Z[0-9A-Z]{10,}|94\d{14,}|TRK-[A-Z0-9-]+)\b/
  );
  const policyMatch = combined.match(
    /\b(?:policy\s*#?\s*|#)(HO-[A-Z0-9-]+|POL-[A-Z0-9-]+|[A-Z]{2,3}-\d{5,})\b/i
  );
  const confirmationMatch = combined.match(
    /\b(?:confirmation|confirm|ref|order)\s*(?:#|code|number)?\s*:?\s*([A-Z0-9-]{5,14})\b/i
  );
  const locationMatch = combined.match(
    /(?:location|address|venue|at)\s*:\s*([^\n.;]{4,70})/i
  );
  const parsedDate = parseDateMention(combined);
  const parsedTime = parseTimeMention(combined);
  const autopay = /autopay|auto-pay|automatically charged|scheduled payment/i.test(
    lower
  );

  const metadata: EmailMetadata = {
    vendor: email.senderName || email.senderEmail.split("@")[0],
    ...(amountMatch ? { amount: amountMatch[0] } : {}),
    ...(parsedDate && (category === "bills" || category === "insurance")
      ? { dueDate: parsedDate }
      : {}),
    ...(parsedDate && (category === "events" || category === "maintenance")
      ? { eventDate: parsedDate }
      : {}),
    ...(parsedTime ? { eventTime: parsedTime } : {}),
    ...(trackingMatch ? { trackingNumber: trackingMatch[1] } : {}),
    ...(policyMatch ? { policyNumber: policyMatch[1] } : {}),
    ...(confirmationMatch ? { confirmationCode: confirmationMatch[1] } : {}),
    ...(locationMatch ? { location: locationMatch[1].trim() } : {}),
    ...(category === "bills" ? { autopay } : {}),
  };

  if (/ups/i.test(combined)) metadata.carrier = "UPS";
  else if (/fedex/i.test(combined)) metadata.carrier = "FedEx";
  else if (/usps/i.test(combined)) metadata.carrier = "USPS";
  else if (/amazon/i.test(combined)) metadata.carrier = "Amazon";

  const proposedTasks: ProposedTask[] = [];
  const proposedEvents: ProposedEvent[] = [];

  if (category === "bills") {
    const due = parsedDate || addDaysIso(7);
    proposedTasks.push({
      id: `pt_${crypto.randomBytes(4).toString("hex")}`,
      title: autopay
        ? `Verify ${metadata.vendor} autopay${metadata.amount ? ` (${metadata.amount})` : ""}`
        : `Pay ${metadata.vendor} bill${metadata.amount ? ` (${metadata.amount})` : ""}`,
      dueDate: due,
      assignee: email.accountRole,
      priority: autopay ? "low" : "high",
      category: "bills",
      selected: true,
    });
  } else if (category === "maintenance") {
    const date = parsedDate || addDaysIso(4);
    proposedEvents.push({
      id: `pe_${crypto.randomBytes(4).toString("hex")}`,
      title: `${metadata.vendor}: ${email.subject.slice(0, 48)}`,
      date,
      time: parsedTime || "09:00",
      endTime: null,
      location: "Home",
      attendees: email.accountRole,
      category: "maintenance",
      selected: true,
    });
    proposedTasks.push({
      id: `pt_${crypto.randomBytes(4).toString("hex")}`,
      title: /quote|estimate/i.test(lower)
        ? `Review & approve ${metadata.vendor} quote${metadata.amount ? ` (${metadata.amount})` : ""}`
        : `Prep house access for ${metadata.vendor} visit`,
      dueDate: date,
      assignee: "either",
      priority: "medium",
      category: "maintenance",
      selected: true,
    });
  } else if (category === "deliveries") {
    const date = parsedDate || addDaysIso(2);
    const sigRequired = /signature|sign for|adult signature/i.test(lower);
    proposedTasks.push({
      id: `pt_${crypto.randomBytes(4).toString("hex")}`,
      title: sigRequired
        ? `Be home to sign for ${metadata.vendor} delivery`
        : `Bring in ${metadata.vendor} package`,
      dueDate: date,
      assignee: "either",
      priority: sigRequired ? "high" : "low",
      category: "deliveries",
      selected: true,
    });
  } else if (category === "insurance") {
    const due = parsedDate || addDaysIso(14);
    proposedTasks.push({
      id: `pt_${crypto.randomBytes(4).toString("hex")}`,
      title: `Review ${metadata.vendor} ${email.subject.slice(0, 46)}`,
      dueDate: due,
      assignee: "either",
      priority: "high",
      category: "insurance",
      selected: true,
    });
  } else {
    const date = parsedDate || addDaysIso(6);
    proposedEvents.push({
      id: `pe_${crypto.randomBytes(4).toString("hex")}`,
      title: email.subject.replace(/^(re:|fwd:|invitation:|reminder:)\s*/i, "").slice(0, 64),
      date,
      time: parsedTime || "18:30",
      endTime: null,
      location: metadata.location || null,
      attendees: "either",
      category: "events",
      selected: true,
    });
    if (/rsvp|bring|confirm|respond|reply|check-in|tickets/i.test(lower)) {
      proposedTasks.push({
        id: `pt_${crypto.randomBytes(4).toString("hex")}`,
        title: /rsvp/i.test(lower)
          ? `RSVP for ${email.subject.slice(0, 42)}`
          : `Prepare & confirm details for ${email.subject.slice(0, 38)}`,
        dueDate: addDaysIso(2),
        assignee: email.accountRole,
        priority: "medium",
        category: "events",
        selected: true,
      });
    }
  }

  const firstSentence =
    email.body
      .replace(/\s+/g, " ")
      .trim()
      .split(/(?<=[.!?])\s+/)
      .slice(0, 2)
      .join(" ")
      .slice(0, 210) || email.subject;

  return {
    isHouseholdRelevant: true,
    category,
    confidence,
    aiSummary: firstSentence,
    aiEngine: "smart-rules",
    metadata,
    proposedTasks,
    proposedEvents,
  };
}

export async function triageEmail(
  email: RawEmailInput,
  partnerAName: string,
  partnerBName: string
): Promise<TriageResult> {
  try {
    if (process.env.GEMINI_API_KEY) {
      const result = await triageWithGemini(email, partnerAName, partnerBName);
      if (result) return result;
    }
    if (process.env.OPENAI_API_KEY) {
      const result = await triageWithOpenAI(email, partnerAName, partnerBName);
      if (result) return result;
    }
  } catch (err) {
    console.warn("[Hearth AI Triage] Falling back to smart-rules:", err);
  }
  return triageWithSmartRules(email);
}
