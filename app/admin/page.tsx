import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { dashboard } from "@/lib/admin/dashboard";
import { fmtDate, fmtTime } from "@/lib/time";
import { pkr } from "@/lib/format";
import { Flash, Status } from "@/components/admin/ui";

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const d = await dashboard();
  const Stat = ({ n, label, href, hot }: { n: string | number; label: string; href?: string; hot?: boolean }) => {
    const inner = (<><p className={`font-[family-name:var(--font-display)] text-4xl ${hot ? "text-bronze-dark" : ""}`}>{n}</p><p className="mt-1 text-sm text-stone">{label}</p></>);
    return href ? <Link href={href} className="block border border-champagne bg-white/40 p-5 hover:border-bronze">{inner}</Link> : <div className="border border-champagne bg-white/40 p-5">{inner}</div>;
  };
  return (
    <div>
      <h1 className="text-3xl">Today at the salon</h1>
      <p className="mt-2 text-stone text-sm">{fmtDate(new Date())} · signed in as {admin.email}</p>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>

      <section aria-label="At a glance" className="mt-4 grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat n={d.counts.review} label="Receipts to verify" href="/admin/payments" hot={d.counts.review > 0} />
        <Stat n={d.counts.today} label="Appointments today" href={`/admin/appointments?from=${d.today}&to=${d.today}`} />
        <Stat n={d.counts.upcoming} label="Confirmed, next 7 days" href="/admin/appointments" />
        <Stat n={d.unreadMessages} label="Unread messages" href="/admin/messages" hot={d.unreadMessages > 0} />
        <Stat n={d.requests} label="Customer change requests" href="/admin/requests" hot={d.requests > 0} />
        <Stat n={d.remindersDue} label="Reminders due (next 2 h)" href="/admin/reminders" hot={d.remindersDue > 0} />
        <Stat n={d.reviewsPending} label="Reviews to approve" href="/admin/reviews" hot={d.reviewsPending > 0} />
        <Stat n={d.lowStock.length} label="Products running low" href="/admin/inventory" hot={d.lowStock.length > 0} />
        <Stat n={d.winBackCount} label="Clients to win back" href="/admin/win-back" />
      </section>

      <section aria-labelledby="ds-h" className="mt-10 border border-champagne bg-white/40 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div><h2 id="ds-h" className="text-2xl">Today so far</h2>
            <p className="mt-1 text-sm text-stone">{d.summary.completed} visit{d.summary.completed === 1 ? "" : "s"} done · {d.summary.still_to_come} still to come{d.summary.no_show ? ` · ${d.summary.no_show} no-show` : ""}</p></div>
          <a className="btn btn-line" href={`https://wa.me/?text=${encodeURIComponent(d.summary.text)}`} target="_blank" rel="noopener noreferrer">Send summary on WhatsApp</a>
        </div>
        <p className="mt-3 font-[family-name:var(--font-display)] text-3xl">{pkr(d.summary.revenue)} <span className="text-sm font-sans text-stone">taken today · expenses {pkr(d.summary.expenses)}</span></p>
      </section>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl">Today&rsquo;s schedule</h2>
        <Link href="/admin/appointments/new" className="btn btn-solid">New walk-in / phone booking</Link>
      </div>
      {d.todayRows.length === 0 ? <p className="mt-4 text-stone text-sm">No confirmed appointments today.</p> : (
        <ul className="mt-4 border-y border-champagne divide-y divide-champagne">
          {d.todayRows.map((r: any) => (
            <li key={r.id}>
              <Link href={`/admin/appointments/${r.id}`} className="grid gap-2 py-3.5 sm:grid-cols-[7rem_1fr_auto] sm:items-center hover:bg-cream/60 px-1">
                <span className="font-[family-name:var(--font-display)] text-lg">{fmtTime(new Date(r.starts_at))}</span>
                <span className="text-sm"><b className="font-medium">{r.full_name}</b> · {r.services}<span className="block text-stone">{r.staff} · {pkr(r.total_pkr)}</span></span>
                <Status s={r.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}

      <h2 className="mt-12 text-2xl">This month</h2>
      <dl className="mt-4 grid grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-5 text-sm">
        {[["Bookings (confirmed + done)", d.month.bookings], ["Completed", d.month.completed], ["Service value completed", pkr(d.month.revenue)],
          ["Advances verified", pkr(d.month.advance)], ["Cancelled", d.month.cancelled], ["No-shows", d.month.no_show]].map(([k, v]) => (
          <div key={String(k)} className="border-t border-champagne pt-3"><dt className="text-stone">{k}</dt><dd className="mt-1 font-[family-name:var(--font-display)] text-2xl">{v}</dd></div>
        ))}
      </dl>
    </div>
  );
}
