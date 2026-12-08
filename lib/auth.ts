import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { pool } from "./db";

const COOKIE = "bell_admin";
const SESSION_HOURS = 12;

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  return `scrypt$${salt}$${scryptSync(password, salt, 64).toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const a = Buffer.from(hash, "hex"), b = scryptSync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}

function secret(): string {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  if (process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET must be set in production");
  // development convenience: a random secret persisted next to the dev database
  const f = path.join(process.cwd(), ".data", "session-secret");
  if (!existsSync(f)) { mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, randomBytes(32).toString("hex"), { mode: 0o600 }); }
  return readFileSync(f, "utf8");
}

const sign = (v: string) => createHmac("sha256", secret()).update(v).digest("base64url");

const PC_SQL = "COALESCE(floor(extract(epoch from password_changed_at) * 1000), 0)::bigint::text";

export async function startSession(userId: string) {
  // The cookie remembers the password version it was issued for; changing the password invalidates every older session (no clock comparison needed).
  const pc = (await pool.query<{ pc: string }>(`SELECT ${PC_SQL} AS pc FROM users WHERE id = $1`, [userId])).rows[0]?.pc ?? "0";
  const payload = Buffer.from(JSON.stringify({ uid: userId, pc, exp: Date.now() + SESSION_HOURS * 3_600_000 })).toString("base64url");
  (await cookies()).set(COOKIE, `${payload}.${sign(payload)}`, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/admin", maxAge: SESSION_HOURS * 3600,
  });
}
export async function endSession() { (await cookies()).delete({ name: COOKIE, path: "/admin" }); }

export type Role = "admin" | "manager" | "viewer";
export interface Admin { id: string; email: string; role: Role }
const RANK: Record<Role, number> = { viewer: 1, manager: 2, admin: 3 };
/** Read-only logins can look at everything they are allowed to see but never change anything. */
export const canWrite = (a: Pick<Admin, "role">) => a.role !== "viewer";

export async function getAdmin(): Promise<Admin | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig) return null;
  const expected = sign(payload);
  if (sig.length !== expected.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const { uid, exp, pc } = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof exp !== "number" || exp < Date.now()) return null;
    const { rows } = await pool.query<Admin>(
      `SELECT id, email, role FROM users WHERE id = $1 AND is_active AND role IN ('admin','manager','viewer') AND ${PC_SQL} = $2`, [uid, String(pc ?? "0")]);
    return rows[0] ?? null;
  } catch { return null; }
}

/** Signed-in staff only. Default: any staff login (including read-only viewers). Pass "manager" to exclude viewers or "admin" for owner-level pages. */
export async function requireAdmin(min: Role = "viewer"): Promise<Admin> {
  const a = await getAdmin();
  if (!a) redirect("/admin/login");
  if (RANK[a.role] < RANK[min]) redirect("/admin?error=" + encodeURIComponent("That area is not available to your login."));
  return a;
}

/** First-run admin. Production needs ADMIN_EMAIL + ADMIN_PASSWORD; dev falls back to a documented local default. */
export async function ensureBootstrapAdmin() {
  const { rows } = await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM users WHERE role IN ('admin','manager') AND is_active");
  if (rows[0].n > 0) return;
  let email = process.env.ADMIN_EMAIL, password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[auth] No admin exists. Set ADMIN_EMAIL and ADMIN_PASSWORD to create the first admin.");
      return;
    }
    email = "admin@bellissimo.local"; password = "bellissimo-dev";
    console.warn(`[auth] DEV ONLY: created default admin ${email} / ${password}. Set ADMIN_EMAIL and ADMIN_PASSWORD for real use.`);
  }
  await pool.query("INSERT INTO users (email, password_hash, role) VALUES ($1, $2, 'admin') ON CONFLICT DO NOTHING", [email, hashPassword(password)]);
}
