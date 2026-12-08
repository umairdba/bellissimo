import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { report } from "@/lib/admin/reports";
import { BookingError } from "@/lib/errors";
import { Flash, L, box, field } from "@/components/admin/ui";
import { pkr } from "@/lib/format";
import { addDays, localDate } from "@/lib/time";

export const metadata = { title: "Reports" };

const Stat = ({ label, value, sub }: { label: string; value: string | number; sub?: string }) => (
  <div className={box}><p className="eyebrow">{label}</p><p className="mt-2 font-[family-name:var(--font-display)] text-3xl">{value}</p>{sub && <p className="mt-1 text-xs text-stone">{sub}</p>}</div>);

export default async function Reports({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  let r: Awaited<ReturnType<typeof report>> | null = null, error = "";
  try { r = await report(sp.from, sp.to); } catch (e) { if (e instanceof BookingError) error = e.message; else throw e; }
  const max = r ? Math.max(1, ...r.daily.map((d) => d.revenue)) : 1;
  return (
    <div>
      <h1 className="text-3xl">Reports</h1>
      <nav aria-label="Quick ranges" className="mt-6 flex flex-wrap gap-2 text-sm">{[7, 30, 90].map((n) => { const t = localDate(new Date()); return <a key={n} href={`?from=${addDays(t, -(n - 1))}&to=${t}`} className="border border-champagne px-3 py-1.5 hover:border-bronze">Last {n} days</a>; })}</nav>
      <form method="get" className="mt-4 flex flex-wrap items-end gap-4">
        <div><L htmlFor="rp-f">From</L><input id="rp-f" type="date" name="from" defaultValue={r?.from ?? sp.from} className={field} /></div>
        <div><L htmlFor="rp-t">To</L><input id="rp-t" type="date" name="to" defaultValue={r?.to ?? sp.to} className={field} /></div>
        <button className="btn btn-line">Show</button>
        {r && me.role !== "viewer" && <a className="btn btn-line" href={`/admin/api/export?type=appointments&from=${r.from}&to=${r.to}`}>Download bookings (CSV)</a>}
      </form>
      <div className="mt-6"><Flash error={error} /></div>
      {r && (<>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Revenue (completed)" value={pkr(r.totals.revenue)} sub={`${r.totals.completed} visit${r.totals.completed === 1 ? "" : "s"} · average ${pkr(r.avgTicket)}`} />
          <Stat label="Booked (confirmed + done)" value={r.totals.booked} sub={`${r.totals.online} online · ${r.totals.walkin} by staff`} />
          <Stat label="Discounts given" value={pkr(r.totals.discounts)} sub="offers, vouchers, packages" />
          <Stat label="No-show rate" value={`${r.noShowRate}%`} sub={`${r.totals.no_show} no-show · ${r.totals.cancelled} cancelled`} />
          <Stat label="Advances collected" value={pkr(r.totals.advances)} />
          <Stat label="Customers served" value={r.customers.customers} sub={`${r.customers.new_customers} new · ${r.customers.customers - r.customers.new_customers} returning`} />
        </div>
        <section className="mt-10" aria-labelledby="rp-d"><h2 id="rp-d" className="text-2xl">Revenue by day</h2>
          {r.daily.length === 0 ? <p className="mt-3 text-sm text-stone">No completed visits in this range.</p> : (
            <table className="mt-4 w-full text-sm"><caption className="sr-only">Revenue and visits by day</caption><thead><tr className="text-left text-stone"><th className="py-2 font-normal">Day</th><th className="font-normal">Visits</th><th className="font-normal text-right">Revenue</th><th className="w-1/2 pl-4"><span className="sr-only">Chart</span></th></tr></thead>
              <tbody>{r.daily.map((d) => <tr key={d.day} className="border-t border-champagne"><td className="py-2">{d.day}</td><td>{d.n}</td><td className="text-right">{pkr(d.revenue)}</td><td className="pl-4" aria-hidden="true"><div className="h-2 bg-bronze/70" style={{ width: `${Math.round((d.revenue / max) * 100)}%` }} /></td></tr>)}</tbody></table>)}
        </section>
        <div className="mt-10 grid gap-10 lg:grid-cols-2">
          <section aria-labelledby="rp-s"><h2 id="rp-s" className="text-2xl">Top services</h2>
            <ul className="mt-3 border-y border-champagne divide-y divide-champagne text-sm">{r.byService.map((s) => <li key={s.name} className="py-2 flex justify-between gap-4"><span>{s.name}</span><span className="text-stone">{s.n} × · {pkr(s.revenue)}</span></li>)}{r.byService.length === 0 && <li className="py-3 text-stone">No data.</li>}</ul></section>
          <section aria-labelledby="rp-st"><h2 id="rp-st" className="text-2xl">By stylist</h2>
            <ul className="mt-3 border-y border-champagne divide-y divide-champagne text-sm">{r.byStylist.map((s) => <li key={s.name} className="py-2 flex justify-between gap-4"><span>{s.name}</span><span className="text-stone">{s.n} visit{s.n === 1 ? "" : "s"} · {pkr(s.revenue)}</span></li>)}{r.byStylist.length === 0 && <li className="py-3 text-stone">No data.</li>}</ul></section>
        </div>
        <p className="mt-10 text-sm">Want to reach out to your best customers? Use the visit filters on the <Link className="underline" href="/admin/customers?sort=visits&minVisits=3">Customers</Link> page.</p>
      </>)}
    </div>
  );
}
