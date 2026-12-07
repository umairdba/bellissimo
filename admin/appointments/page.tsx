import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listAppointments } from "@/lib/admin/appointments";
import { fmtDate, fmtTime, localDate } from "@/lib/time";
import { pkr } from "@/lib/format";
import { field, Flash, L, Status } from "@/components/admin/ui";

export default async function Appointments({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const today = localDate(new Date());
  const from = sp.from !== undefined ? sp.from : today;
  const rows = await listAppointments({ from: from || undefined, to: sp.to, status: sp.status, q: sp.q, archived: sp.archived === "1" });
  const statuses = ["held", "payment_submitted", "confirmed", "completed", "cancelled", "rejected", "expired", "no_show"];
  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl">Bookings</h1>
        <Link href="/admin/appointments/new" className="btn btn-solid">New walk-in / phone booking</Link>
      </div>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <form method="get" className="mt-2 grid gap-5 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto] items-end">
        <div><L htmlFor="f-from">From</L><input id="f-from" type="date" name="from" defaultValue={from} className={field} /></div>
        <div><L htmlFor="f-to">To</L><input id="f-to" type="date" name="to" defaultValue={sp.to} className={field} /></div>
        <div><L htmlFor="f-status">Status</L><select id="f-status" name="status" defaultValue={sp.status ?? ""} className={field}><option value="">All</option>{statuses.map((s) => <option key={s} value={s}>{s.replace("_", " ")}</option>)}</select></div>
        <div><L htmlFor="f-q">Name, phone or reference</L><input id="f-q" name="q" defaultValue={sp.q} className={field} maxLength={80} /></div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={sp.archived === "1"} className="size-5 accent-[#7a5c33]" />Show archived</label>
        <button className="btn btn-line">Filter</button>
      </form>
      <p className="mt-6 text-sm text-stone">{rows.length} booking{rows.length === 1 ? "" : "s"}{rows.length === 200 ? " (showing the first 200)" : ""}</p>
      <ul className="mt-3 border-y border-champagne divide-y divide-champagne">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/admin/appointments/${r.id}`} className="grid gap-1.5 py-3.5 px-1 hover:bg-cream/60 md:grid-cols-[13rem_1fr_auto] md:items-center">
              <span className="text-sm"><b className="font-medium">{fmtDate(new Date(r.starts_at))}</b><br />{fmtTime(new Date(r.starts_at))}</span>
              <span className="text-sm">{r.full_name} · {r.services}<span className="block text-stone">{r.reference} · {r.staff} · {pkr(r.total_pkr)}{r.source === "admin" ? " · taken by staff" : ""}</span></span>
              <Status s={r.status} />
            </Link>
          </li>
        ))}
        {rows.length === 0 && <li className="py-6 text-stone text-sm">No bookings match.</li>}
      </ul>
    </div>
  );
}
