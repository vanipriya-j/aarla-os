export type GrowthRole = "admin" | "growth" | "mentor";
export type Actor = { role: GrowthRole; username: string };

export type Stage = {
  code: string;
  name: string;
  kind: "active" | "won" | "lost" | "nurture";
  position: number;
};

export const defaults = {
  activity_types: ["Email", "Call", "WhatsApp", "Meeting", "Research", "Note", "Proposal", "Other"],
  priorities: ["Normal", "High", "Low"],
  sources: ["Research", "Referral", "Inbound", "Event", "Other"],
  follow_up_rules: {} as Record<string, number>,
  default_owner: null as string | null,
};

export type Settings = typeof defaults;

export type Icp = {
  id: string;
  name: string;
  description: string | null;
  qualification_notes: string | null;
  active: boolean;
};

export type Prospect = {
  id: string;
  company_id: string;
  contact_id: string;
  company: string;
  contact: string;
  email: string | null;
  phone: string | null;
  website: string | null;
  city: string | null;
  icp: string;
  icp_id: string;
  owner: string;
  stage: string;
  stage_name: string;
  kind: Stage["kind"];
  priority: string;
  source: string;
  requirement: string | null;
  potential_value: string | null;
  expected_close: string | null;
  lost_reason: string | null;
  nurture_reason: string | null;
  nurture_date: string | null;
  archived_at: Date | null;
  assigned_at: Date;
  stage_since: Date;
  created_at: Date;
  last_interaction: Date | null;
  next_action: string | null;
  next_due: Date | null;
};

export type Activity = {
  id: string; prospect_id: string; type: string; occurred_at: Date; owner: string;
  summary: string; outcome: string | null; external_ref: string | null; event: string | null;
};
export type FollowUp = {
  id: string; prospect_id: string; owner: string; action: string; due_at: Date;
  status: "pending" | "completed" | "skipped"; completion_note: string | null; completed_at: Date | null;
};
export type Meeting = {
  id: string; prospect_id: string; scheduled_at: Date; type: string; attendees: string | null;
  notes: string | null; requirement: string | null; budget: string | null; timeline: string | null;
  referrals: string | null; next_step: string | null; next_step_date: Date | null;
  completed_at: Date | null; created_by: string;
};
export type Opportunity = {
  id: string; prospect_id: string; title: string; requirement: string | null;
  estimated_value: string | null; actual_value: string | null; stage: string;
  kind: Stage["kind"]; expected_close: string | null; proposal_ref: string | null; result_reason: string | null;
};
export type Company = {
  name: string; website: string | null; industry: string | null; city: string | null;
  state: string | null; country: string | null; company_size: string | null;
  source_url: string | null; research_notes: string | null;
};
export type Contact = {
  id: string; name: string; designation: string | null; department: string | null;
  email: string | null; phone: string | null; linkedin_url: string | null;
  preferred_channel: string | null; verification: string; do_not_contact: boolean;
  suppression_reason: string | null;
};

export class GrowthError extends Error {}

export function assertEditor(actor: Actor, adminOnly = false) {
  if (actor.role === "mentor" || (adminOnly && actor.role !== "admin")) {
    throw new GrowthError("You do not have permission to make this change.");
  }
}

export function canEditProspect(actor: Actor, prospect: Pick<Prospect, "owner" | "archived_at">) {
  return !prospect.archived_at && (actor.role === "admin" ||
    (actor.role === "growth" && actor.username === prospect.owner));
}

export const growthTimezone = "Asia/Kolkata";
const localOffset = "+05:30";

export function parseDateTime(value: string) {
  const parsed = new Date(`${value}${localOffset}`);
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(value) || !Number.isFinite(+parsed) ||
      localInput(parsed) !== value) {
    throw new GrowthError("Enter a valid date and time (IST).");
  }
  return parsed;
}

export function localInput(date?: Date | null) {
  if (!date) return "";
  return new Date(+date + 330 * 60_000).toISOString().slice(0, 16);
}

export function normalizeDomain(value: string) {
  if (!value) return null;
  try {
    const url = new URL(value.includes("://") ? value : `https://${value}`);
    if (["https:", "http:"].includes(url.protocol) && url.hostname.includes(".") &&
        !url.username && !url.password) {
      return url.hostname.toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
    }
  } catch { /* invalid website */ }
  throw new GrowthError("Enter a valid company website.");
}

export function normalizeEmail(email: string) {
  const value = email.trim().toLowerCase();
  if (!value) return null;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new GrowthError("Enter a valid business email.");
  return value;
}

export function normalizePhone(phone: string) {
  if (!phone) return null;
  if (!/^[+\d().\s-]+$/.test(phone)) throw new GrowthError("Enter a valid phone number.");
  const digits = phone.replace(/\D/g, "");
  const international = digits.startsWith("00") ? digits.slice(2) : digits;
  if (international.length < 7 || international.length > 15) throw new GrowthError("Enter a valid phone number.");
  if (international.length === 10 && /^[6-9]/.test(international) && !phone.startsWith("+")) {
    return `91${international}`;
  }
  return international;
}
