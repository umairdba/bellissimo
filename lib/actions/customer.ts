"use server";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { BookingError } from "../errors";
import { dbLimited } from "../ratelimit";
import { createRequest, submitReview } from "../customer";
import { joinWaitlist } from "../admin/perks";

export type Res = { ok: true; message: string } | { ok: false; error: string };

async function guard(key: string, fn: () => Promise<string>): Promise<Res> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (await dbLimited(`${key}:${ip}`, 8, 10 * 60_000)) return { ok: false, error: "Too many attempts. Please wait a few minutes or call the salon." };
  try { const message = await fn(); revalidatePath("/", "layout"); return { ok: true, message }; }
  catch (e) {
    if (e instanceof BookingError) return { ok: false, error: e.message };
    console.error("[customer action]", e);
    return { ok: false, error: "Something went wrong. Please try again or call the salon." };
  }
}

export async function requestCancel(token: string, note: string): Promise<Res> {
  return guard("req", async () => { await createRequest(token, { kind: "cancel", note }); return "Request sent. The salon will confirm shortly."; });
}
export async function requestReschedule(token: string, date: string, time: string, note: string): Promise<Res> {
  return guard("req", async () => { await createRequest(token, { kind: "reschedule", date, time, note }); return "Request sent. Your current time stays booked until the salon approves the change."; });
}
export async function sendReview(token: string, f: { rating: number; comment: string; name: string }): Promise<Res> {
  return guard("rev", async () => { await submitReview(token, f); return "Thank you! Your review will appear once the salon has approved it."; });
}
export async function joinWaitlistAction(f: { name: string; phone: string; serviceId: number; date: string; from: string; to: string; note: string }): Promise<Res> {
  return guard("wait", async () => { await joinWaitlist(f); return "You're on the waiting list. If a time opens up, the salon will message you on WhatsApp."; });
}
