"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { markPaymentSent } from "../review";
import { dbLimited } from "../ratelimit";

export interface SentState { ok: boolean; error?: string }

/**
 * Customer taps "I've sent the receipt on WhatsApp". The booking moves held -> payment_submitted, which stops the
 * 15-minute timer and puts it in the admin's review queue. It is NOT confirmed until an admin approves it.
 */
export async function markReceiptSent(token: string, _prev: SentState): Promise<SentState> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (await dbLimited(`sent:${ip}`, 15, 10 * 60_000)) return { ok: false, error: "Too many attempts. Please wait a few minutes." };
  if (!/^[0-9a-f]{48}$/.test(token)) return { ok: false, error: "Invalid booking link." };

  try {
    const err = await markPaymentSent(token);
    if (err) return { ok: false, error: err };
  } catch (e) {
    console.error("markReceiptSent failed", e);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
  revalidatePath(`/booking/${token}`);
  return { ok: true };
}
