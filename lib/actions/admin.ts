"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { pool } from "../db";
import { canWrite, endSession, ensureBootstrapAdmin, getAdmin, startSession, verifyPassword } from "../auth";
import { READ_ONLY } from "../errors";
import { dbBlocked, dbClear, dbRecordFailure } from "../ratelimit";
import { BookingError } from "../errors";
import { confirmBooking, rejectBooking } from "../review";

export interface LoginState { error?: string; email?: string }

export async function login(_p: LoginState, form: FormData): Promise<LoginState> {
  const ip = ((await headers()).get("x-forwarded-for") ?? "local").split(",")[0].trim();
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const password = String(form.get("password") ?? "");
  const [ipKey, mailKey] = [`login:${ip}`, `loginmail:${email.slice(0, 160)}`];
  // Only FAILED sign-ins count: 8 per IP or 10 per email in 10 minutes. A correct password is never blocked by someone else's typos from another address.
  if ((await dbBlocked(ipKey, 8, 10 * 60_000)) || (await dbBlocked(mailKey, 10, 10 * 60_000))) return { error: "Too many failed attempts. Try again in a few minutes.", email };
  await ensureBootstrapAdmin();
  const { rows } = await pool.query<{ id: string; password_hash: string }>(
    "SELECT id, password_hash FROM users WHERE email = $1 AND is_active AND role IN ('admin','manager','viewer')", [email]);
  const ok = rows[0] ? verifyPassword(password, rows[0].password_hash) : verifyPassword(password, "scrypt$00$00"); // keep timing similar
  if (!rows[0] || !ok) { await dbRecordFailure(ipKey); await dbRecordFailure(mailKey); return { error: "Incorrect email or password.", email }; }
  await dbClear(ipKey); await dbClear(mailKey);
  await pool.query("UPDATE users SET last_login_at = now() WHERE id = $1", [rows[0].id]);
  await startSession(rows[0].id);
  redirect("/admin");
}

export async function logout() { await endSession(); redirect("/admin/login"); }


/** Admin confirms the advance arrived on WhatsApp / bank. Booking -> confirmed, receipt issued. */
export async function approveBooking(form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (!canWrite(admin)) redirect(`/admin/payments?error=${encodeURIComponent(READ_ONLY)}`);
  try {
    await confirmBooking(admin.id, { appointmentId: String(form.get("id") ?? ""), method: String(form.get("method") ?? ""), reference: String(form.get("reference") ?? "") });
  } catch (e) {
    if (e instanceof BookingError) redirect(`/admin/payments?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/admin/payments");
  redirect("/admin/payments?done=confirmed");
}

export async function rejectBookingAction(form: FormData): Promise<void> {
  const admin = await getAdmin();
  if (!admin) redirect("/admin/login");
  if (!canWrite(admin)) redirect(`/admin/payments?error=${encodeURIComponent(READ_ONLY)}`);
  try {
    await rejectBooking(admin.id, String(form.get("id") ?? ""), String(form.get("reason") ?? ""));
  } catch (e) {
    if (e instanceof BookingError) redirect(`/admin/payments?error=${encodeURIComponent(e.message)}`);
    throw e;
  }
  revalidatePath("/admin/payments");
  redirect("/admin/payments?done=rejected");
}
