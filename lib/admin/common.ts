import type { Queryable } from "../db";
import { BookingError } from "../errors";

export const audit = (q: Queryable, actorId: string, action: string, entity: string, entityId: string | number, diff: unknown = {}) =>
  q.query("INSERT INTO audit_log (actor_id, action, entity, entity_id, diff) VALUES ($1, $2, $3, $4, $5::jsonb)", [actorId, action, entity, String(entityId), JSON.stringify(diff)]);

export const text = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);

/** Whole number in range, or a friendly error naming the field. */
export function int(v: unknown, label: string, min: number, max: number): number {
  const s = String(v ?? "").trim();
  if (!/^-?\d+$/.test(s)) throw new BookingError(`${label} must be a whole number.`);
  const n = Number(s);
  if (n < min || n > max) throw new BookingError(`${label} must be between ${min.toLocaleString("en-PK")} and ${max.toLocaleString("en-PK")}.`);
  return n;
}

export const hhmm = (v: unknown, label: string): string => {
  const s = String(v ?? "").trim().slice(0, 5);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(s)) throw new BookingError(`${label} must be a time like 10:00.`);
  return s;
};

export const isDate = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));

export const bool = (v: unknown) => v === "on" || v === "true" || v === true || v === "1";

/** Turns a few common database errors into messages an admin can act on. */
export function friendly(e: any): never {
  if (e instanceof BookingError) throw e;
  if (e?.code === "23505") throw new BookingError("That value is already in use. Please choose a different one.");
  if (e?.code === "23514") throw new BookingError("Those values are not allowed together (for example, an online-bookable service needs a price).");
  if (e?.code === "23503") throw new BookingError("This record is still in use elsewhere, so it can't be removed. Deactivate it instead.");
  if (e?.code === "23P01") throw new BookingError("That time overlaps another booking for the same stylist.");
  throw e;
}

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "item";
