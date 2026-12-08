"use server";
import { headers } from "next/headers";
import { createHold, type HoldInput } from "../booking";
import { BookingError } from "../errors";
import { dbLimited, limited } from "../ratelimit";
import { pool } from "../db";
import { buildQuote } from "../offers";
import { normalisePhone } from "../booking";
import type { DiscountLine } from "../pricing";

export type HoldResult = { ok: true; token: string } | { ok: false; error: string };

export async function holdAppointment(input: HoldInput): Promise<HoldResult> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const tooMany = { ok: false as const, error: "Too many booking attempts. Please wait a few minutes or call the salon." };
  if (await dbLimited(`hold:${ip}`, 10, 10 * 60_000)) return tooMany;
  // one phone number can't tie up the diary either (stops someone blocking slots with endless fake holds)
  const digits = String(input.phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length >= 7 && await dbLimited(`holdphone:${digits}`, 8, 60 * 60_000)) return tooMany;
  try {
    const ids = Array.isArray(input.serviceIds) ? input.serviceIds.map(Number).filter((n) => Number.isInteger(n) && n > 0) : [];
    const { token } = await createHold({
      serviceIds: ids,
      staffId: input.staffId ? Number(input.staffId) : null,
      date: String(input.date), time: String(input.time), quick: input.quick === true,
      packageId: input.packageId ? Number(input.packageId) : null, voucher: input.voucher ? String(input.voucher).slice(0, 24) : null,
      name: String(input.name ?? ""), phone: String(input.phone ?? ""), email: String(input.email ?? ""), notes: String(input.notes ?? ""),
    });
    return { ok: true, token };
  } catch (e) {
    if (e instanceof BookingError) return { ok: false, error: e.message };
    console.error("hold failed", e);
    return { ok: false, error: "Something went wrong. Please try again or call the salon." };
  }
}

export type QuoteResult =
  | { ok: true; subtotal: number; lines: DiscountLine[]; discount: number; total: number; advance: number; payAtSalon: number; notes: string[]; loyalty: { visits: number; every: number; stamps: number; untilReward: number; nextIsReward: boolean } | null }
  | { ok: false; error: string; voucherError?: boolean };

/** Live price preview for the wizard. Same function the hold uses, so what the customer sees is what is charged. */
export async function quoteBooking(i: { serviceIds: number[]; packageId?: number | null; voucher?: string | null; phone?: string; email?: string; date?: string; time?: string }): Promise<QuoteResult> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (limited(`quote:${ip}`, 60, 60_000)) return { ok: false, error: "Too many requests. Please wait a moment." };
  const ids = (Array.isArray(i.serviceIds) ? i.serviceIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0 && n < 2_147_483_647).slice(0, 20);
  if (ids.length === 0) return { ok: false, error: "Choose a service first." };
  try {
    const { rows } = await pool.query<{ id: number; price: number }>("SELECT id, price_pkr AS price FROM services WHERE id = ANY($1::int[]) AND is_active AND online_bookable AND price_pkr IS NOT NULL", [ids]);
    if (rows.length !== new Set(ids).size) return { ok: false, error: "One of the services is no longer available." };
    const q = await buildQuote(pool, { services: rows, packageId: i.packageId ? Number(i.packageId) : null, voucherCode: i.voucher ? String(i.voucher) : null, phone: i.phone ? normalisePhone(String(i.phone)) : null, email: i.email ? String(i.email).trim().toLowerCase().slice(0, 160) : null, date: /^\d{4}-\d{2}-\d{2}$/.test(String(i.date)) ? String(i.date) : null, time: /^\d{2}:\d{2}$/.test(String(i.time)) ? String(i.time) : null });
    return { ok: true, ...q.pricing, notes: q.notes, loyalty: q.loyalty };
  } catch (e) {
    if (e instanceof BookingError) return { ok: false, error: e.message, voucherError: true };
    console.error("quote failed", e);
    return { ok: false, error: "Could not calculate the price. Please try again." };
  }
}
