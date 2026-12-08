import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listCustomers } from "@/lib/admin/customers";
import { fmtDate } from "@/lib/time";
import { pkr, prettyPhone } from "@/lib/format";
import { field, L } from "@/components/admin/ui";

export const metadata = { title: "Customers" };

type SP = { q?: string; minVisits?: string; maxVisits?: string; lapsedDays?: string; sort?: string };

export default async function Customers({ searchParams }: { searchParams: Promise<SP> }) {
  const me = await requireAdmin();
  const sp = await searchParams;
  const sort = sp.sort === "visits" || sp.sort === "spent" ? sp.sort : "recent";
  const rows = await listCustomers({ q: sp.q, minVisits: sp.minVisits as any, maxVisits: sp.maxVisits as any, lapsedDays: sp.lapsedDays as any, sort });
  const qs = new URLSearchParams(Object.entries(sp).filter(([, v]) => typeof v === "string" && v !== "") as [string, string][]).toString();
  return (
    <div>
      <h1 className="text-3xl">Customers</h1>
      <form method="get" className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4 max-w-4xl">
        <div className="sm:col-span-2 lg:col-span-4"><L htmlFor="c-q">Search name, phone or email</L><input id="c-q" name="q" defaultValue={sp.q ?? ""} maxLength={80} className={field} /></div>
        <div><L htmlFor="c-min">Visits at least</L><input id="c-min" name="minVisits" inputMode="numeric" defaultValue={sp.minVisits ?? ""} className={field} /></div>
        <div><L htmlFor="c-max">Visits at most</L><input id="c-max" name="maxVisits" inputMode="numeric" defaultValue={sp.maxVisits ?? ""} className={field} /></div>
        <div><L htmlFor="c-lap">Not seen for (days)</L><input id="c-lap" name="lapsedDays" inputMode="numeric" defaultValue={sp.lapsedDays ?? ""} className={field} /></div>
        <div><L htmlFor="c-sort">Sort by</L><select id="c-sort" name="sort" defaultValue={sort} className={field}><option value="recent">Most recent</option><option value="visits">Most visits</option><option value="spent">Most spent</option></select></div>
        <div className="sm:col-span-2 lg:col-span-4 flex flex-wrap gap-3"><button className="btn btn-solid">Filter</button><Link href="/admin/customers" className="btn btn-line">Clear</Link>{me.role === "admin" && <a href={`/admin/api/export?type=customers&${qs}`} className="btn btn-line">Download list (CSV)</a>}</div>
      </form>
      <p className="mt-4 text-xs text-stone">Tip: “Visits at least 5” finds your regulars to thank with an offer. “Not seen for 60 days” finds customers to win back. “Visits at most 1” finds one-time visitors.</p>
      <p className="mt-6 text-sm text-stone">{rows.length} customer{rows.length === 1 ? "" : "s"}</p>
      <ul className="mt-3 border-y border-champagne divide-y divide-champagne">
        {rows.map((c) => (
          <li key={c.id} className="grid gap-1 py-3.5 px-1 hover:bg-cream/60 md:grid-cols-[1fr_12rem_14rem_7rem] md:items-center">
            <Link href={`/admin/customers/${c.id}`}><b className="font-medium">{c.full_name}</b><span className="block text-sm text-stone break-all">{c.email || "no email"}</span></Link>
            <span className="text-sm">{prettyPhone(c.phone)}</span>
            <span className="text-sm text-stone">{c.visits} visit{c.visits === 1 ? "" : "s"} · {pkr(c.spent)}{c.upcoming ? ` · ${c.upcoming} upcoming` : ""}{c.last_visit ? <><br />last {fmtDate(new Date(c.last_visit))}</> : null}</span>
            <a className="text-sm underline" href={`https://wa.me/${c.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>
          </li>
        ))}
        {rows.length === 0 && <li className="py-6 text-sm text-stone">No customers found.</li>}
      </ul>
    </div>
  );
}
