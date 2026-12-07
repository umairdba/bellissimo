import { pool } from "@/lib/db";
import { fmtDate, fmtTime } from "@/lib/time";
import { removeTimeOffAction } from "@/lib/actions/manage";

/** Upcoming closures / days off for one stylist, or for the whole salon when staffId is null. */
export async function TimeOffList({ staffId, back }: { staffId: number | null; back: string }) {
  const rows = (await pool.query<{ id: number; s: string; e: string; reason: string | null }>(
    `SELECT id, lower(period) AS s, upper(period) AS e, reason FROM time_blocks
      WHERE ${staffId === null ? "staff_id IS NULL" : "staff_id = $1"} AND upper(period) > now() ORDER BY lower(period)`, staffId === null ? [] : [staffId])).rows;
  if (rows.length === 0) return <p className="mt-4 text-sm text-stone">Nothing scheduled.</p>;
  return (
    <ul className="mt-4 border-y border-champagne divide-y divide-champagne text-sm">
      {rows.map((r) => {
        const s = new Date(r.s), e = new Date(r.e);
        return (
          <li key={r.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <span>{fmtDate(s)} {fmtTime(s) !== "12:00 AM" ? fmtTime(s) : ""} → {fmtDate(new Date(e.getTime() - 1))} {fmtTime(e) !== "12:00 AM" ? fmtTime(e) : ""}{r.reason ? <span className="text-stone"> · {r.reason}</span> : null}</span>
            <form action={removeTimeOffAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="back" value={back} /><button className="underline underline-offset-4 text-stone hover:text-ink">Remove</button></form>
          </li>
        );
      })}
    </ul>
  );
}
