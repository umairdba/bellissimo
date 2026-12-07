"use server";
import { headers } from "next/headers";
import { pool } from "../db";

export interface ContactState { ok: boolean; error?: string; values?: Record<string, string> }

const clean = (v: FormDataEntryValue | null, max: number) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);

export async function sendContact(_prev: ContactState, form: FormData): Promise<ContactState> {
  if (clean(form.get("website"), 50)) return { ok: true }; // honeypot: silently drop bots

  const name = clean(form.get("name"), 120);
  const email = clean(form.get("email"), 160);
  const phone = clean(form.get("phone"), 20).replace(/[\s-]/g, "");
  const message = clean(form.get("message"), 2000);

  const values = { name, email, phone, message };
  if (!name || !message) return { ok: false, values, error: "Please enter your name and a message." };
  if (!email && !phone) return { ok: false, values, error: "Please give an email address or phone number so we can reply." };
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, values, error: "That email address doesn’t look right." };
  if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) return { ok: false, values, error: "That phone number doesn’t look right." };

  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || null;

  try {
    if (ip) {
      const { rows } = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM contact_messages WHERE ip = $1 AND created_at > now() - interval '1 hour'", [ip]);
      if (rows[0].n >= 5) return { ok: false, values, error: "Too many messages. Please try again later or call us." };
    }
    await pool.query(
      "INSERT INTO contact_messages (full_name, email, phone, message, ip) VALUES ($1, NULLIF($2,''), NULLIF($3,''), $4, $5)",
      [name, email, phone, message, ip],
    );
    return { ok: true };
  } catch (e) {
    console.error("contact insert failed", e);
    return { ok: false, values, error: "Something went wrong. Please call us instead." };
  }
}
