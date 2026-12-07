import { pool } from "./db";
import { BookingError } from "./errors";
import { normalisePhone } from "./booking";
import { addDays, localDate } from "./time";
import { isDate, text } from "./admin/common";

export const BRIDAL_SERVICES = ["Bridal makeup", "Hair styling", "Skin prep and facial", "Hands and feet", "Family and bridesmaids"] as const;
export const BRIDAL_BUDGETS = ["Under Rs. 50,000", "Rs. 50,000 to 100,000", "Rs. 100,000 to 200,000", "Over Rs. 200,000", "Not sure yet"] as const;

export interface BridalInput { name?: unknown; phone?: unknown; date?: unknown; party?: unknown; services?: unknown; trial?: unknown; budget?: unknown; notes?: unknown }

const nice = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function validateBridal(f: BridalInput, today = localDate(new Date())) {
  const name = text(f.name, 80); if (name.length < 2) throw new BookingError("Please enter your name.");
  const phone = normalisePhone(String(f.phone ?? "")); if (!phone) throw new BookingError("Please enter a valid mobile number so we can reply on WhatsApp, e.g. 0300 0000001.");
  const date = String(f.date ?? ""); if (!isDate(date)) throw new BookingError("Please choose your wedding date.");
  if (date < today) throw new BookingError("The wedding date can't be in the past.");
  if (date > addDays(today, 730)) throw new BookingError("That date is too far ahead. Please choose a date within two years.");
  const party = Number(f.party); if (!Number.isInteger(party) || party < 1 || party > 25) throw new BookingError("How many people need styling? Enter a number from 1 to 25.");
  const list = (Array.isArray(f.services) ? f.services : f.services ? [f.services] : []).map(String).filter((s) => (BRIDAL_SERVICES as readonly string[]).includes(s));
  const services = [...new Set(list)];
  if (services.length === 0) throw new BookingError("Choose at least one thing you'd like help with.");
  const trial = f.trial === "yes" || f.trial === "on" || f.trial === true;
  const budget = (BRIDAL_BUDGETS as readonly string[]).includes(String(f.budget)) ? String(f.budget) : null;
  const notes = text(f.notes, 800) || null;
  const message = ["Bridal enquiry", `Wedding date: ${nice(date)}`, `People to style: ${party}`, `Interested in: ${services.join(", ")}`, `Trial wanted: ${trial ? "yes" : "no"}`, budget ? `Budget: ${budget}` : null, notes ? `Notes: ${notes}` : null].filter(Boolean).join("\n");
  return { name, phone, date, party, services, trial, budget, notes, message };
}

export async function submitBridal(f: BridalInput, ip: string | null, today = localDate(new Date())) {
  const v = validateBridal(f, today);
  if (ip) {
    const n = (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM contact_messages WHERE ip = $1 AND created_at > now() - interval '1 hour'", [ip])).rows[0].n;
    if (n >= 5) throw new BookingError("Too many enquiries from this connection. Please try again later or call us.");
  }
  const dup = (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM contact_messages WHERE kind = 'bridal' AND phone = $1 AND created_at > now() - interval '1 day'", [v.phone])).rows[0].n;
  if (dup >= 2) throw new BookingError("We already have your enquiry and will message you on WhatsApp soon.");
  const { date, party, services, trial, budget, notes } = v;
  await pool.query("INSERT INTO contact_messages (full_name, phone, message, ip, kind, details) VALUES ($1, $2, $3, $4, 'bridal', $5::jsonb)", [v.name, v.phone, v.message, ip, JSON.stringify({ date, party, services, trial, budget, notes })]);
}
