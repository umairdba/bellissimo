"use server";
import { headers } from "next/headers";
import { submitBridal } from "../bridal";
import { BookingError } from "../errors";

export type BridalResult = { ok: true } | { ok: false; error: string };

export async function sendBridalAction(input: { name: string; phone: string; date: string; party: string; services: string[]; trial: boolean; budget: string; notes: string; website?: string }): Promise<BridalResult> {
  if (input.website) return { ok: true }; // honeypot
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;
  try { await submitBridal(input, ip); return { ok: true }; }
  catch (e) {
    if (e instanceof BookingError) return { ok: false, error: e.message };
    console.error("bridal enquiry failed", e);
    return { ok: false, error: "Something went wrong. Please call or WhatsApp us instead." };
  }
}
