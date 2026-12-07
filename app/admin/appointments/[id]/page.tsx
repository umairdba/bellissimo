import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getAppointment } from "@/lib/admin/appointments";
import { approveBooking, rejectBookingAction } from "@/lib/actions/admin";
import { cancelAction, completeAction, noShowAction } from "@/lib/actions/manage";
import { addDays, fmtDate, fmtTime, localDate } from "@/lib/time";
import { pkr, prettyPhone } from "@/lib/format";
import { Crumb, Flash, L, Status, box, field } from "@/components/admin/ui";
import { RescheduleForm } from "@/components/admin/RescheduleForm";

export const metadata = { title: "Booking" };

const Methods = ({ id, def = "cash" }: { id: string; def?: string }) => (
  <select id={id} name="method" className={field} defaultValue={def}>
    <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="easypaisa">Easypaisa</option><option value="jazzcash">JazzCash</option>
  </select>
);

export default async function Detail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin();
  const { id } = await params; const sp = await searchParams;
  const a = await getAppointment(id);
  if (!a) notFound();
  const today = localDate(new Date());
  const live = ["held", "payment_submitted", "confirmed"].includes(a.status);
  const start = new Date(a.starts_at);
  const wa = `https://wa.me/${a.phone.replace(/\D/g, "")}`;
  const balance = a.total_pkr - a.advance_pkr;
  return (
    <div>
      <Crumb href="/admin/appointments">Bookings</Crumb>
      <div className="mt-3 flex flex-wrap items-center gap-4"><h1 className="text-3xl">{a.reference}</h1><Status s={a.status} /></div>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="space-y-8">
          <section aria-labelledby="d-info" className={box}>
            <h2 id="d-info" className="text-xl">Appointment</h2>
            <dl className="mt-4 grid sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
              <div><dt className="text-stone">When</dt><dd>{fmtDate(start)}, {fmtTime(start)} – {fmtTime(new Date(a.ends_at))}</dd></div>
              <div><dt className="text-stone">Stylist</dt><dd>{a.staff}</dd></div>
              <div><dt className="text-stone">Customer</dt><dd><Link className="underline" href={`/admin/customers/${a.customer_id}`}>{a.full_name}</Link></dd></div>
              <div><dt className="text-stone">Contact</dt><dd><a className="underline" href={`tel:${a.phone}`}>{prettyPhone(a.phone)}</a> · <a className="underline" href={wa} target="_blank" rel="noopener noreferrer">WhatsApp</a>{a.email && <><br /><a className="underline break-all" href={`mailto:${a.email}`}>{a.email}</a></>}</dd></div>
              <div><dt className="text-stone">Booked</dt><dd>{a.source === "admin" ? "By staff (walk-in / phone)" : "Online"}</dd></div>
              {a.notes && <div className="sm:col-span-2"><dt className="text-stone">Customer notes</dt><dd className="whitespace-pre-wrap">{a.notes}</dd></div>}
              {a.cancel_reason && <div className="sm:col-span-2"><dt className="text-stone">Reason recorded</dt><dd>{a.cancel_reason}</dd></div>}
            </dl>
            <ul className="mt-5 border-t border-champagne text-sm divide-y divide-champagne">
              {a.serviceRows.map((s, i) => <li key={i} className="py-2 flex justify-between gap-4"><span>{s.name_snapshot} <span className="text-stone">· {s.duration_min} min</span></span><span>{pkr(s.price_pkr)}</span></li>)}
              {(a as any).discount_lines?.length > 0 && <li className="py-2 flex justify-between"><span>Subtotal</span><span>{pkr((a as any).subtotal_pkr)}</span></li>}
              {((a as any).discount_lines ?? []).map((d: any) => <li key={d.label} className="py-2 flex justify-between text-bronze-dark"><span>{d.label}</span><span>− {pkr(d.amount)}</span></li>)}
              <li className="py-2 flex justify-between font-medium"><span>Total</span><span>{pkr(a.total_pkr)}</span></li>
              <li className="py-2 flex justify-between"><span>Advance {a.advance_pkr === 0 ? "(none taken)" : ""}</span><span>{pkr(a.advance_pkr)}</span></li>
              <li className="py-2 flex justify-between"><span>Balance at salon</span><span>{pkr(balance)}</span></li>
            </ul>
          </section>

          <section aria-labelledby="d-pay" className={box}>
            <h2 id="d-pay" className="text-xl">Payments &amp; receipts</h2>
            {a.payments.length === 0 && <p className="mt-3 text-sm text-stone">No payments recorded.</p>}
            <ul className="mt-3 text-sm divide-y divide-champagne">
              {a.payments.map((p: any) => <li key={p.id} className="py-2.5 flex flex-wrap justify-between gap-x-6"><span className="capitalize">{p.kind} · {pkr(p.amount_pkr)} · {(p.method ?? "method not set").replace("_", " ")}{p.transaction_ref ? ` · ${p.transaction_ref}` : ""}</span><span className="text-stone">{p.status}{p.reject_reason ? ` (${p.reject_reason})` : ""}</span></li>)}
            </ul>
            {a.receipts.length > 0 && <p className="mt-3 text-sm">{a.receipts.map((r) => <a key={r.receipt_no} className="underline mr-5" href={`/booking/${a.access_token}/receipt${r.type === "final" ? "?type=final" : ""}`} target="_blank" rel="noopener noreferrer">{r.receipt_no} ({r.type})</a>)}</p>}
          </section>

          {live && (
            <section aria-labelledby="d-move" className={box}>
              <h2 id="d-move" className="text-xl">Reschedule</h2>
              <p className="mt-1 mb-5 text-sm text-stone">Only times this stylist is free are offered. Duration and price stay as booked.</p>
              <RescheduleForm id={a.id} today={today} maxDate={addDays(today, 90)} startDate={localDate(start)} staffId={a.staff_id} />
            </section>
          )}

          <section aria-labelledby="d-log" className={box}>
            <h2 id="d-log" className="text-xl">History</h2>
            <ul className="mt-3 text-sm divide-y divide-champagne">
              <li className="py-2 flex justify-between gap-4"><span>Created</span><span className="text-stone">{fmtDate(new Date(a.created_at))}, {fmtTime(new Date(a.created_at))}</span></li>
              {a.history.map((h, i) => <li key={i} className="py-2 flex justify-between gap-4"><span>{h.action.replace(/^booking\./, "").replace("_", " ")} <span className="text-stone">· {h.email ?? "system"}</span></span><span className="text-stone">{fmtDate(new Date(h.at))}, {fmtTime(new Date(h.at))}</span></li>)}
            </ul>
          </section>
        </div>

        <aside className="space-y-6" aria-label="Actions">
          {["held", "payment_submitted", "expired"].includes(a.status) && (
            <div className={box}>
              <h2 className="text-xl">Payment</h2>
              <form action={approveBooking} className="mt-3 space-y-3"><input type="hidden" name="id" value={a.id} />
                <div><L htmlFor="ap-m">Received via</L><Methods id="ap-m" def="bank_transfer" /></div>
                <input name="reference" placeholder="Transaction ID (optional)" maxLength={60} className={field} aria-label="Transaction ID" />
                <button className="btn btn-solid w-full">Payment received. Confirm</button></form>
              {a.status !== "expired" && <form action={rejectBookingAction} className="mt-4 space-y-3"><input type="hidden" name="id" value={a.id} />
                <input name="reason" placeholder="Reason (shown to customer)" maxLength={300} className={field} aria-label="Rejection reason" />
                <button className="btn btn-line w-full">Reject &amp; release slot</button></form>}
            </div>
          )}
          {a.status === "confirmed" && (
            <div className={box}>
              <h2 className="text-xl">Service done</h2>
              <form action={completeAction} className="mt-3 space-y-3"><input type="hidden" name="id" value={a.id} />
                {balance > 0 ? (<>
                  <p className="text-sm">Collect the balance: <b>{pkr(balance)}</b></p>
                  <div><L htmlFor="cp-m">Paid by</L><Methods id="cp-m" /></div>
                  <input name="reference" placeholder="Transaction ID (optional)" maxLength={60} className={field} aria-label="Balance transaction ID" />
                </>) : <p className="text-sm text-stone">Nothing left to collect.</p>}
                <button className="btn btn-solid w-full">Mark completed &amp; issue receipt</button></form>
              <form action={noShowAction} className="mt-4"><input type="hidden" name="id" value={a.id} /><button className="btn btn-line w-full">Customer didn&rsquo;t come (no-show)</button></form>
            </div>
          )}
          {live && (
            <div className={box}>
              <h2 className="text-xl">Cancel booking</h2>
              <form action={cancelAction} className="mt-3 space-y-3"><input type="hidden" name="id" value={a.id} />
                <input name="reason" placeholder="Reason" maxLength={300} className={field} aria-label="Cancellation reason" />
                {a.advance_pkr > 0 && a.status === "confirmed" && <label className="flex items-start gap-3 text-sm"><input type="checkbox" name="refund" className="mt-0.5 size-5 accent-[#7a5c33]" /><span>Advance will be refunded<span className="block text-xs text-stone">Marks it refunded here. You return the money yourself.</span></span></label>}
                <button className="btn btn-line w-full">Cancel booking</button></form>
            </div>
          )}
          <div className={box}><h2 className="text-xl">Customer page</h2><p className="mt-2 text-sm text-stone">What the customer sees:</p><p className="mt-2 text-sm"><a className="underline" href={`/booking/${a.access_token}`} target="_blank" rel="noopener noreferrer">Open booking page</a></p></div>
        </aside>
      </div>
    </div>
  );
}
