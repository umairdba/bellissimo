import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { insights, type Insights } from "@/lib/admin/insights";
import { BookingError } from "@/lib/errors";
import { Flash, L, box, field } from "@/components/admin/ui";
import { pkr } from "@/lib/format";
import { addDays, localDate } from "@/lib/time";

export const metadata = { title: "Business insights" };

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const H = Array.from({ length: 12 }, (_, i) => i + 10); // 10:00 .. 21:00
// five fixed colour steps, each with a text colour that passes contrast
const SHADE: [string, string][] = [["transparent", "#3d3a36"], ["#f1e6d3", "#1c1a17"], ["#ddc7a3", "#1c1a17"], ["#5f4627", "#ffffff"], ["#3f2f1a", "#ffffff"]];
const lvl = (n: number, max: number) => (n === 0 ? 0 : Math.min(4, 1 + Math.floor((n / max) * 4 - 0.0001)));
const hh = (h: number) => `${((h + 11) % 12) + 1}${h < 12 ? "am" : "pm"}`;
const KIND: Record<string, string> = { default: "Online discount", slowhour: "Slow-hour discount", member: "Membership discount", birthday: "Birthday gifts", loyalty: "Loyalty reward", package: "Package saving", voucher: "Vouchers & gift vouchers" };

const Stat = ({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: "bad" | "good" }) => (
  <div className={box}><p className="eyebrow">{label}</p><p className={`mt-2 font-[family-name:var(--font-display)] text-3xl ${tone === "bad" ? "text-red-900" : ""}`}>{value}</p>{sub && <p className="mt-1 text-xs text-stone">{sub}</p>}</div>);
function Bars({ rows, label, valueLabel }: { rows: { k: string; v: number; sub?: string }[]; label: string; valueLabel: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.v));
  return (<ul aria-label={label} className="space-y-1.5">{rows.map((r) => (
    <li key={r.k} className="grid grid-cols-[7.5rem_1fr_auto] items-center gap-3 text-sm"><span className="truncate" title={r.k}>{r.k}</span>
      <span className="h-3 bg-cream" aria-hidden><span className="block h-3 bg-bronze" style={{ width: `${Math.max(2, (r.v / max) * 100)}%` }} /></span>
      <span className="text-right whitespace-nowrap">{valueLabel(r.v)}{r.sub && <span className="text-xs text-stone"> · {r.sub}</span>}</span></li>))}</ul>);
}
const Sec = ({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) => (
  <section aria-labelledby={id} className="mt-12"><h2 id={id} className="text-2xl">{title}</h2>{hint && <p className="mt-1 text-sm text-stone max-w-3xl">{hint}</p>}<div className="mt-5">{children}</div></section>);

export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ from?: string; to?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  let r: Insights | null = null, error = "";
  try { r = await insights(sp.from, sp.to); } catch (e) { if (e instanceof BookingError) error = e.message; else throw e; }
  const gridMax = r ? Math.max(1, ...Object.values(r.grid)) : 1;
  return (
    <div>
      <h1 className="text-3xl">Business insights</h1>
      <p className="mt-2 text-sm text-stone max-w-3xl">Everything here is added up from your bookings, sales, stock and expenses. Nothing is typed in by hand. <Link href="/admin/reports" className="underline underline-offset-4">Simple report →</Link></p>
      <nav aria-label="Quick ranges" className="mt-6 flex flex-wrap gap-2 text-sm">{[7, 30, 90].map((n) => { const t = localDate(new Date()); return <a key={n} href={`?from=${addDays(t, -(n - 1))}&to=${t}`} className="border border-champagne px-3 py-1.5 hover:border-bronze">Last {n} days</a>; })}</nav>
      <form method="get" className="mt-4 flex flex-wrap items-end gap-4">
        <div><L htmlFor="in-f">From</L><input id="in-f" type="date" name="from" defaultValue={r?.from ?? sp.from} className={field} /></div>
        <div><L htmlFor="in-t">To</L><input id="in-t" type="date" name="to" defaultValue={r?.to ?? sp.to} className={field} /></div>
        <button className="btn btn-line">Show</button>
      </form>
      <div className="mt-6"><Flash error={error} /></div>
      {r && (<>
        <section aria-label="Money at a glance" className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Revenue" value={pkr(r.money.revenue)} sub={`Services ${pkr(r.money.serviceRevenue)} · products ${pkr(r.money.productRevenue)} · memberships ${pkr(r.money.membershipRevenue)}`} />
          <Stat label="Expenses" value={pkr(r.money.expenses)} sub={`Plus ${pkr(r.money.commission)} staff commission`} />
          <Stat label="Net profit" value={pkr(r.money.net)} sub={`${r.money.marginPct}% of revenue`} tone={r.money.net < 0 ? "bad" : "good"} />
          <Stat label="Average per day" value={pkr(r.avgPerDay)} sub={`${r.visits} visits · ${pkr(r.avgTicket)} per visit`} />
        </section>
        <p className="mt-3 text-xs text-stone max-w-3xl">Net profit = revenue − staff commission − recorded expenses. Stock you buy counts as an expense when you record it. Discounts ({pkr(r.money.discounts)}) are already taken off the revenue.</p>

        <Sec id="in-rev" title="Revenue" hint="By day, week and month (completed visits plus nothing else, so it matches the Reports page).">
          <div className="grid gap-8 lg:grid-cols-2">
            <div><h3 className="text-lg mb-3">By month</h3><Bars label="Revenue by month" rows={r.monthly.map((m) => ({ k: m.month, v: m.revenue, sub: `${m.n} visits` }))} valueLabel={pkr} /></div>
            <div><h3 className="text-lg mb-3">By week (starting Monday)</h3><Bars label="Revenue by week" rows={r.weekly.map((m) => ({ k: m.week, v: m.revenue, sub: `${m.n}` }))} valueLabel={pkr} /></div>
          </div>
          <details className="mt-6"><summary className="cursor-pointer text-sm underline underline-offset-4">Day by day ({r.daily.length} days)</summary>
            <div className="mt-3 max-h-80 overflow-auto"><Bars label="Revenue by day" rows={r.daily.map((d) => ({ k: d.day, v: d.revenue, sub: `${d.n}` }))} valueLabel={pkr} /></div></details>
        </Sec>

        <Sec id="in-svc" title="Services" hint="What earns the most, and what is booked most.">
          <div className="grid gap-8 lg:grid-cols-2">
            <div><h3 className="text-lg mb-3">By revenue</h3><Bars label="Top services by revenue" rows={r.byService.slice(0, 10).map((s) => ({ k: s.name.replace(/ \(demo\)$/i, ""), v: s.revenue }))} valueLabel={pkr} /></div>
            <div><h3 className="text-lg mb-3">Most popular (times booked)</h3><Bars label="Top services by count" rows={[...r.byService].sort((a, b) => b.n - a.n).slice(0, 10).map((s) => ({ k: s.name.replace(/ \(demo\)$/i, ""), v: s.n }))} valueLabel={(n) => String(n)} /></div>
          </div>
        </Sec>

        <Sec id="in-staff" title="Staff" hint="Revenue each person brought in, their average ticket and the commission earned. Commission rates are set on the Staff page.">
          <div className="overflow-x-auto"><table className="w-full text-sm min-w-[640px]"><caption className="sr-only">Staff performance</caption>
            <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Stylist</th><th className="pr-4 font-normal text-right">Visits</th><th className="pr-4 font-normal text-right">Revenue</th><th className="pr-4 font-normal text-right">Avg ticket</th><th className="pr-4 font-normal text-right">Rate</th><th className="pr-4 font-normal text-right">Commission</th><th className="font-normal text-right">No-shows</th></tr></thead>
            <tbody>{r.byStaff.map((s) => <tr key={s.name} className="border-b border-champagne/60"><td className="py-2 pr-4">{s.name}</td><td className="pr-4 text-right">{s.n}</td><td className="pr-4 text-right">{pkr(s.revenue)}</td><td className="pr-4 text-right">{pkr(s.avg_ticket)}</td><td className="pr-4 text-right">{s.pct}%</td><td className="pr-4 text-right">{pkr(s.commission)}</td><td className="text-right">{s.no_shows}</td></tr>)}</tbody>
            <tfoot><tr className="font-medium"><td className="pt-2">Total</td><td className="text-right">{r.byStaff.reduce((n, s) => n + s.n, 0)}</td><td className="text-right">{pkr(r.byStaff.reduce((n, s) => n + s.revenue, 0))}</td><td /><td /><td className="text-right">{pkr(r.byStaff.reduce((n, s) => n + s.commission, 0))}</td><td className="text-right">{r.byStaff.reduce((n, s) => n + s.no_shows, 0)}</td></tr></tfoot></table></div>
        </Sec>

        <Sec id="in-cust" title="Customers" hint="New clients are people who first came to the salon in this period.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Customers served" value={r.customers.customers} />
            <Stat label="New customers" value={r.customers.new_customers} sub={`${r.customers.newPct}% of those served`} />
            <Stat label="Returning customers" value={r.customers.returning_customers} />
            <Stat label="Repeat rate" value={`${r.customers.repeatRatePct}%`} sub="came back or visited more than once" />
          </div>
          <p className="mt-3 text-sm"><Link href="/admin/win-back" className="underline underline-offset-4">Clients who haven&rsquo;t been in for a while →</Link></p>
        </Sec>

        <Sec id="in-hours" title="Busy and quiet hours" hint="Number of appointments by day and hour. Darker means busier. The lightest cells are where a slow-hour discount can fill empty chairs.">
          <div className="grid gap-4 sm:grid-cols-2 mb-6">
            <div className={box}><p className="eyebrow">Busiest hours</p><p className="mt-2">{r.peak.map((h) => `${hh(h.hour)} (${h.n})`).join(" · ") || "–"}</p></div>
            <div className={box}><p className="eyebrow">Quietest hours</p><p className="mt-2">{r.slow.map((h) => `${hh(h.hour)} (${h.n})`).join(" · ") || "–"}</p><p className="mt-1 text-xs"><Link href="/admin/slow-hours" className="underline underline-offset-4">Set a slow-hour discount →</Link></p></div>
          </div>
          <div className="overflow-x-auto"><table className="text-xs min-w-[640px]"><caption className="sr-only">Appointments by weekday and hour</caption>
            <thead><tr><th className="p-1" /> {H.map((h) => <th key={h} scope="col" className="p-1 font-normal text-stone">{hh(h)}</th>)}</tr></thead>
            <tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => <tr key={d}><th scope="row" className="p-1 pr-3 text-left font-normal">{DAYS[d]}</th>{H.map((h) => { const n = r.grid[`${d}-${h}`] ?? 0; return <td key={h} className="p-0.5"><span className="block w-11 py-1.5 text-center border border-champagne/60" style={{ background: SHADE[lvl(n, gridMax)][0], color: SHADE[lvl(n, gridMax)][1] }}>{n || "·"}</span></td>; })}</tr>)}</tbody></table></div>
        </Sec>

        <Sec id="in-disc" title="Discounts" hint="How much each kind of discount cost you and how many bookings used it.">
          {r.discounts.length === 0 ? <p className="text-sm text-stone">No discounts were used in this period.</p> : (
            <div className="overflow-x-auto"><table className="w-full text-sm min-w-[520px]"><caption className="sr-only">Discount performance</caption>
              <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Discount</th><th className="pr-4 font-normal text-right">Bookings</th><th className="pr-4 font-normal text-right">Given away</th><th className="font-normal text-right">Revenue from them</th></tr></thead>
              <tbody>{r.discounts.map((d) => <tr key={d.kind} className="border-b border-champagne/60"><td className="py-2 pr-4">{KIND[d.kind] ?? d.kind}</td><td className="pr-4 text-right">{d.bookings}</td><td className="pr-4 text-right">{pkr(d.given)}</td><td className="text-right">{pkr(d.revenue)}</td></tr>)}</tbody></table></div>)}
        </Sec>

        <Sec id="in-fun" title="Bookings: conversion, cancellations, no-shows">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label="Online bookings that went ahead" value={`${r.funnel.onlineConversionPct}%`} sub={`${r.funnel.online_ok} of ${r.funnel.online} started online`} />
            <Stat label="Cancelled" value={`${r.funnel.cancelRatePct}%`} sub={`${r.funnel.cancelled} bookings`} />
            <Stat label="No-shows" value={`${r.funnel.noShowRatePct}%`} sub={`${r.funnel.no_show} bookings`} />
            <Stat label="Walk-ins" value={r.funnel.walkin} sub={`vs ${r.funnel.online} online`} />
          </div>
          <p className="mt-3 text-xs text-stone">{r.funnel.lost} online bookings were never paid or were rejected (expired or rejected).</p>
        </Sec>

        <Sec id="in-exp" title="Expenses" hint="Where the money goes.">
          <Bars label="Expenses by category" rows={r.expenseByCategory.map((e) => ({ k: e.category[0].toUpperCase() + e.category.slice(1), v: e.total }))} valueLabel={pkr} />
          <p className="mt-3 text-sm"><Link href="/admin/expenses" className="underline underline-offset-4">Add or review expenses →</Link></p>
        </Sec>

        <Sec id="in-inv" title="Products & stock" hint="Retail sales and what the salon uses. Items at or below their low-stock level are flagged.">
          <div className="overflow-x-auto"><table className="w-full text-sm min-w-[600px]"><caption className="sr-only">Product performance</caption>
            <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Product</th><th className="pr-4 font-normal text-right">Sold</th><th className="pr-4 font-normal text-right">Revenue</th><th className="pr-4 font-normal text-right">Used</th><th className="font-normal text-right">In stock</th></tr></thead>
            <tbody>{r.inventory.map((p) => <tr key={p.id} className="border-b border-champagne/60"><td className="py-2 pr-4">{p.name.replace(/ \(demo\)$/i, "")}</td><td className="pr-4 text-right">{p.sold || "–"}</td><td className="pr-4 text-right">{p.revenue ? pkr(p.revenue) : "–"}</td><td className="pr-4 text-right">{p.used || "–"}</td><td className={`text-right ${p.stock <= p.reorder_level ? "font-semibold text-red-900" : ""}`}>{p.stock}{p.stock <= p.reorder_level ? " · low" : ""}</td></tr>)}</tbody></table></div>
          <p className="mt-3 text-sm"><Link href="/admin/inventory" className="underline underline-offset-4">Manage inventory →</Link></p>
        </Sec>
      </>)}
    </div>
  );
}
