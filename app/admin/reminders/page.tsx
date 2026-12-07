import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { reminderView } from "@/lib/admin/reminders";
import { reminderAction } from "@/lib/actions/manage";
import { AutoRefresh } from "@/components/AutoRefresh";
import { Flash } from "@/components/admin/ui";
import { fmtTime } from "@/lib/time";
import { prettyPhone } from "@/lib/format";

export const metadata = { title: "Reminders" };
export const dynamic = "force-dynamic";

type Item = Awaited<ReturnType<typeof reminderView>>["due"][number];
const when = (m: number) => (m < 1 ? "now" : m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)} h ${m % 60} min`);

function Row({ r, undo }: { r: Item; undo?: boolean }) {
  return (
    <li className="py-3.5 grid gap-2 md:grid-cols-[1fr_auto] md:items-center">
      <div><p><b className="font-medium">{fmtTime(new Date(r.starts_at))}</b> · {r.full_name} <span className="text-stone">({when(r.minutes)})</span></p>
        <p className="text-sm text-stone">{r.services} · {r.staff} · {prettyPhone(r.phone)} · <Link className="underline" href={`/admin/appointments/${r.id}`}>{r.reference}</Link></p></div>
      <div className="flex flex-wrap items-center gap-3">
        {!undo && <a href={r.link} target="_blank" rel="noopener noreferrer" className="btn btn-solid !min-h-10">Open WhatsApp</a>}
        <form action={reminderAction}><input type="hidden" name="id" value={r.id} />{undo && <input type="hidden" name="undo" value="1" />}<button className="btn btn-line !min-h-10">{undo ? "Undo" : "Mark as sent"}</button></form>
      </div>
    </li>
  );
}

export default async function Reminders({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const v = await reminderView();
  return (
    <div>
      <AutoRefresh seconds={60} />
      <h1 className="text-3xl">Reminders</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Keep this page open at the front desk. When a booking is due, tap <b>Open WhatsApp</b>: the message is already written. Press send in WhatsApp, then <b>Mark as sent</b>. (Fully automatic WhatsApp needs the paid official WhatsApp Business API; this free way takes about five seconds per customer.) The page refreshes by itself every minute.</p>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <h2 className="text-xl mt-4">Due now · starting within {v.windowMin} minutes ({v.due.length})</h2>
      <ul className="mt-2 border-y border-champagne divide-y divide-champagne">{v.due.map((r) => <Row key={r.id} r={r} />)}{v.due.length === 0 && <li className="py-5 text-sm text-stone">No reminders due right now.</li>}</ul>
      <h2 className="text-xl mt-10">Later (next 36 hours) ({v.later.length})</h2>
      <ul className="mt-2 border-y border-champagne divide-y divide-champagne">{v.later.map((r) => <Row key={r.id} r={r} />)}{v.later.length === 0 && <li className="py-5 text-sm text-stone">Nothing else coming up.</li>}</ul>
      <h2 className="text-xl mt-10">Already reminded ({v.sent.length})</h2>
      <ul className="mt-2 border-y border-champagne divide-y divide-champagne">{v.sent.map((r) => <Row key={r.id} r={r} undo />)}{v.sent.length === 0 && <li className="py-5 text-sm text-stone">None yet.</li>}</ul>
      <p className="mt-6 text-sm text-stone">The message text and the “due” window can be changed in <Link className="underline" href="/admin/offers#settings">Offers &amp; vouchers</Link>.</p>
    </div>
  );
}
