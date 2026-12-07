import { requireAdmin } from "@/lib/auth";
import { pool } from "@/lib/db";
import { fmtDate, fmtTime } from "@/lib/time";

export const metadata = { title: "Activity" };

export default async function Activity() {
  await requireAdmin("admin");
  const rows = (await pool.query<{ id: number; action: string; entity: string; entity_id: string; at: string; email: string | null; diff: any }>(
    "SELECT l.id, l.action, l.entity, l.entity_id, l.at, l.diff, u.email FROM audit_log l LEFT JOIN users u ON u.id = l.actor_id ORDER BY l.at DESC, l.id DESC LIMIT 200")).rows;
  return (
    <div>
      <h1 className="text-3xl">Activity log</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Who changed what, newest first (last 200). Passwords and payment account numbers are never written here.</p>
      <ul className="mt-6 border-y border-champagne divide-y divide-champagne text-sm">
        {rows.map((r) => (
          <li key={r.id} className="py-2.5 grid gap-1 md:grid-cols-[13rem_14rem_1fr]"><span className="text-stone">{fmtDate(new Date(r.at))}, {fmtTime(new Date(r.at))}</span><span className="break-all">{r.email ?? "system"}</span><span><b className="font-medium">{r.action}</b> <span className="text-stone">· {r.entity} {r.entity === "appointment" && r.diff?.reference ? r.diff.reference : r.entity_id.slice(0, 8)}</span></span></li>
        ))}
      </ul>
    </div>
  );
}
