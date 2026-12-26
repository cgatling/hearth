import type { Assignee, HouseCategory, Household } from "./types";

export const CATEGORY_META: Record<
  HouseCategory,
  { label: string; shortLabel: string; description: string }
> = {
  bills: {
    label: "Bills & Utilities",
    shortLabel: "Bills",
    description: "Energy, water, internet, mortgage, and autopay statements",
  },
  maintenance: {
    label: "Maintenance & Contractors",
    shortLabel: "Maintenance",
    description: "Plumbers, HVAC, estimates, repairs, and home upkeep",
  },
  deliveries: {
    label: "Deliveries & Orders",
    shortLabel: "Deliveries",
    description: "Packages, freight windows, tracking, and signature alerts",
  },
  insurance: {
    label: "Insurance & Home Docs",
    shortLabel: "Insurance",
    description: "Homeowners policies, renewals, HOA notices, and property taxes",
  },
  events: {
    label: "Events & Plans",
    shortLabel: "Events",
    description: "Dinners, invites, reservations, travel, and family plans",
  },
};

export function formatAssignee(assignee: Assignee, household: Household): string {
  if (assignee === "partner_a") return household.partnerAName;
  if (assignee === "partner_b") return household.partnerBName;
  return "Either";
}

export function formatShortDate(dateStr: string | null): string {
  if (!dateStr) return "No date";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const dt = new Date(
    Number(parts[0]),
    Number(parts[1]) - 1,
    Number(parts[2])
  );
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
}

export function formatTime12h(timeStr: string | null): string {
  if (!timeStr) return "";
  const [hStr, mStr] = timeStr.split(":");
  const h = Number(hStr);
  if (Number.isNaN(h)) return timeStr;
  const suffix = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${mStr || "00"} ${suffix}`;
}

export function formatRelativeTimestamp(iso: string | null): string {
  if (!iso) return "Never";
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function parseDollarAmount(amount?: string | null): number {
  if (!amount) return 0;
  const cleaned = amount.replace(/[^0-9.]/g, "");
  const num = parseFloat(cleaned);
  return Number.isFinite(num) ? num : 0;
}

export const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
