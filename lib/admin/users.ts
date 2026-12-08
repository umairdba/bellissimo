import { pool } from "../db";
import { BookingError } from "../errors";
import { hashPassword, verifyPassword } from "../auth";
import { audit, friendly, text } from "./common";

export function checkPassword(pw: string, email = "") {
  if (pw.length < 10) throw new BookingError("Use at least 10 characters for the password.");
  if (pw.length > 200) throw new BookingError("That password is too long.");
  if (email && pw.toLowerCase().includes(email.split("@")[0].toLowerCase()) && email.split("@")[0].length > 3) throw new BookingError("The password shouldn't contain the email name.");
  if (/^(.)\1+$/.test(pw) || /^(password|12345678|qwertyuiop|bellissimo)/i.test(pw)) throw new BookingError("That password is too easy to guess.");
}

export async function changePassword(adminId: string, current: string, next: string, confirm: string) {
  if (next !== confirm) throw new BookingError("The new passwords don't match.");
  await pool.tx(async (q) => {
    const u = (await q.query<{ email: string; password_hash: string }>("SELECT email, password_hash FROM users WHERE id = $1", [adminId])).rows[0];
    if (!u || !verifyPassword(current, u.password_hash)) throw new BookingError("Your current password is incorrect.");
    checkPassword(next, u.email);
    if (verifyPassword(next, u.password_hash)) throw new BookingError("Choose a password different from the current one.");
    await q.query("UPDATE users SET password_hash = $2, password_changed_at = now() WHERE id = $1", [adminId, hashPassword(next)]);
    await audit(q, adminId, "user.password_change", "user", adminId);
  });
}

export async function createStaffLogin(adminId: string, f: { email: string; password: string; role: string }) {
  const email = text(f.email, 160).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new BookingError("Please enter a valid email address.");
  if (!["admin", "manager", "viewer"].includes(f.role)) throw new BookingError("Choose a role.");
  checkPassword(f.password, email);
  try {
    await pool.tx(async (q) => {
      const id = (await q.query<{ id: string }>("INSERT INTO users (email, password_hash, role) VALUES ($1,$2,$3::user_role) RETURNING id", [email, hashPassword(f.password), f.role])).rows[0].id;
      await audit(q, adminId, "user.create", "user", id, { email, role: f.role });
    });
  } catch (e: any) { if (e?.code === "23505") throw new BookingError("A login with that email already exists."); friendly(e); }
}

export async function setLoginActive(adminId: string, userId: string, active: boolean) {
  if (!active && userId === adminId) throw new BookingError("You can't deactivate your own login.");
  await pool.tx(async (q) => {
    const u = (await q.query<{ role: string; is_active: boolean }>("SELECT role, is_active FROM users WHERE id = $1 AND role IN ('admin','manager','viewer') FOR UPDATE", [userId])).rows[0];
    if (!u) throw new BookingError("Login not found.");
    if (!active && u.role === "admin" && (await q.query<{ n: number }>("SELECT count(*)::int n FROM users WHERE role = 'admin' AND is_active AND id <> $1", [userId])).rows[0].n === 0)
      throw new BookingError("At least one active admin must remain.");
    await q.query("UPDATE users SET is_active = $2 WHERE id = $1", [userId, active]);
    await audit(q, adminId, active ? "user.activate" : "user.deactivate", "user", userId);
  });
}

export const listLogins = async () => (await pool.query<{ id: string; email: string; role: string; is_active: boolean; last_login_at: string | null }>(
  "SELECT id, email, role, is_active, last_login_at FROM users WHERE role IN ('admin','manager','viewer') ORDER BY created_at")).rows;
