import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { listRequests } from "@/lib/admin/requests";
import { decideRequestAction } from "@/lib/actions/manage";
import { Flash, field } from "@/components/admin/ui";
import { fmtDate, fmtTime } from "@/lib/time";
import { prettyPhone } from "@/lib/format";

export const metadata = { title: "Change requests" };

export default async function Requests({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const rows = await listRequests();
  const pending = rows.filter((r) => r.status === "pending");
  const done = rows.filter((r) => r.status !== "pending");
  return (
    <div>
      <h1 className="text-3xl">Change requests</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Customers ask for a new time or to cancel from their booking page. Nothing changes until you approve. Approving applies the change straight away.</p>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <h2 className="text-xl mt-4">Waiting ({pending.length})</h2>
      <ul className="mt-3 space-y-4">
        {pending.map((r) => (
          <li key={r.id} className="border border-bronze/50 bg-cream/50 p-5">
            <p className="font-medium">{r.kind === "cancel" ? "Wants to cancel" : "Wants a new time"} · <Link className="underline" href={`/admin/appointments/${r.appointment_id}`}>{r.reference}</Link></p>
            <p className="mt-1 text-sm">{r.full_name} · <a className="underline" href={`tel:${r.phone}`}>{prettyPhone(r.phone)}</a> · {r.services}</p>
            <p className="mt-1 text-sm">Now: {fmtDate(new Date(r.starts_at))}, {fmtTime(new Date(r.starts_at))}{r.requested_start && <> → <strong>{fmtDate(new Date(r.requested_start))}, {fmtTime(new Date(r.requested_start))}</strong></>}</p>
            {r.note && <p className="mt-1 text-sm text-stone">“{r.note}”</p>}
            <form action={decideRequestAction} className="mt-4 flex flex-wrap items-end gap-3">
              <input type="hidden" name="id" value={r.id} />
              <input name="note" placeholder="Note to file (optional)" maxLength={300} className={`${field} max-w-xs`} aria-label="Note" />
              {r.kind === "cancel" && r.advance_pkr > 0 && <label className="text-sm flex items-center gap-2"><input type="checkbox" name="refund" className="size-5 accent-[#7a5c33]" />Refund the advance</label>}
              <button name="decision" value="approve" className="btn btn-solid">Approve</button>
              <button name="decision" value="decline" className="btn btn-line">Decline</button>
            </form>
          </li>
        ))}
        {pending.length === 0 && <li className="text-sm text-stone">Nothing waiting.</li>}
      </ul>
      <h2 className="text-xl mt-10">Answered</h2>
      <ul className="mt-3 border-y border-champagne divide-y divide-champagne text-sm">
        {done.map((r) => <li key={r.id} className="py-2.5 flex flex-wrap justify-between gap-x-6"><span>{r.reference} · {r.full_name} · {r.kind}</span><span className="text-stone">{r.status}{r.admin_note ? ` · ${r.admin_note}` : ""}</span></li>)}
        {done.length === 0 && <li className="py-4 text-stone">None yet.</li>}
      </ul>
    </div>
  );
}
