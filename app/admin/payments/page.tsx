import { pool } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { approveBooking, rejectBookingAction } from "@/lib/actions/admin";
import { expireHolds } from "@/lib/booking";
import { fmtDate, fmtTime } from "@/lib/time";
import { pkr } from "@/lib/format";

interface Row {
  id: string; reference: string; status: string; starts_at: string; total_pkr: number; advance_pkr: number; hold_expires_at: string | null;
  updated_at: string; full_name: string; phone: string; staff: string; services: string; notes: string | null;
}

const when = (s: string) => `${fmtDate(new Date(s))}, ${fmtTime(new Date(s))}`;
const field = "w-full border-b border-ink/40 bg-transparent py-2 text-sm";

function Card({ r, kind }: { r: Row; kind: "review" | "held" | "expired" }) {
  const waCust = `https://wa.me/${r.phone.replace(/\D/g, "")}`;
  return (
    <li className="border border-champagne bg-white/40 p-5 grid gap-5 lg:grid-cols-[1fr_20rem]">
      <div className="text-sm space-y-1.5">
        <p className="font-[family-name:var(--font-display)] text-xl">{r.reference} · advance {pkr(r.advance_pkr)}</p>
        <p>{r.full_name} · <a className="underline" href={`tel:${r.phone}`}>{r.phone}</a> · <a className="underline" href={waCust} target="_blank" rel="noopener noreferrer">WhatsApp customer</a></p>
        <p className="text-stone">{r.services} · {r.staff}</p>
        <p className="text-stone">{when(r.starts_at)} · Total {pkr(r.total_pkr)}</p>
        {r.notes && <p className="text-stone">Notes: {r.notes}</p>}
        {kind === "held" && r.hold_expires_at && <p className="text-xs text-stone">Slot held until {fmtTime(new Date(r.hold_expires_at))}. Customer has not yet said they sent a receipt.</p>}
        {kind === "expired" && <p className="text-xs text-stone">Hold expired {when(r.updated_at)}. If the customer paid late and the slot is still free, you can still confirm.</p>}
      </div>
      <div className="space-y-3">
        <form action={approveBooking} className="space-y-2">
          <input type="hidden" name="id" value={r.id} />
          <label className="eyebrow block" htmlFor={`m-${r.id}`}>Received via</label>
          <select id={`m-${r.id}`} name="method" required className={field} defaultValue="bank_transfer">
            <option value="bank_transfer">Bank transfer</option><option value="easypaisa">Easypaisa</option><option value="jazzcash">JazzCash</option><option value="cash">Cash</option>
          </select>
          <input name="reference" placeholder="Transaction ID (optional)" maxLength={60} className={field} aria-label="Transaction ID" />
          <button className="btn btn-solid w-full">Payment received. Confirm</button>
        </form>
        {kind !== "expired" && (
          <form action={rejectBookingAction} className="space-y-2">
            <input type="hidden" name="id" value={r.id} />
            <input name="reason" placeholder="Reason (shown to customer)" maxLength={300} className={field} aria-label="Rejection reason" />
            <button className="btn btn-line w-full">Reject &amp; release slot</button>
          </form>
        )}
      </div>
    </li>
  );
}

export default async function Payments({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin();
  await expireHolds();
  const sp = await searchParams;
  const base = `
    SELECT a.id, a.reference, a.status, a.starts_at, a.total_pkr, a.advance_pkr, a.hold_expires_at, a.updated_at, a.notes,
           c.full_name, c.phone, st.display_name AS staff,
           (SELECT string_agg(name_snapshot, ', ' ORDER BY sort_order) FROM appointment_services WHERE appointment_id = a.id) AS services
      FROM appointments a JOIN customers c ON c.id = a.customer_id JOIN staff st ON st.id = a.staff_id`;
  const [review, held, expired, recent] = await Promise.all([
    pool.query<Row>(`${base} WHERE a.status = 'payment_submitted' ORDER BY a.updated_at`),
    pool.query<Row>(`${base} WHERE a.status = 'held' ORDER BY a.hold_expires_at`),
    pool.query<Row>(`${base} WHERE a.status = 'expired' AND a.updated_at > now() - interval '24 hours' AND a.starts_at > now() ORDER BY a.updated_at DESC`),
    pool.query<Row>(`${base} WHERE a.status IN ('confirmed','rejected') ORDER BY a.updated_at DESC LIMIT 15`),
  ]);

  return (
    <div>
      <h1 className="text-3xl">Bookings awaiting payment</h1>
      <p className="mt-2 text-stone text-sm max-w-2xl">Customers send their receipt to the salon&rsquo;s WhatsApp. Check it against your bank or wallet, then confirm the booking here. A booking is only confirmed when you do this.</p>
      {sp.error && <p role="alert" className="mt-6 border border-red-800/40 bg-red-50 text-red-900 p-4 text-sm">{sp.error}</p>}
      {sp.done && <p role="status" className="mt-6 border border-bronze/40 bg-cream p-4 text-sm">Booking {sp.done}.</p>}

      <h2 className="mt-10 text-xl">Customer says receipt sent ({review.rows.length})</h2>
      {review.rows.length === 0 && <p className="mt-4 text-stone text-sm">Nothing waiting.</p>}
      <ul className="mt-4 space-y-4">{review.rows.map((r) => <Card key={r.id} r={r} kind="review" />)}</ul>

      <h2 className="mt-12 text-xl">Slot held, waiting for customer ({held.rows.length})</h2>
      {held.rows.length === 0 && <p className="mt-4 text-stone text-sm">None.</p>}
      <ul className="mt-4 space-y-4">{held.rows.map((r) => <Card key={r.id} r={r} kind="held" />)}</ul>

      {expired.rows.length > 0 && (<>
        <h2 className="mt-12 text-xl">Expired in the last 24 hours ({expired.rows.length})</h2>
        <ul className="mt-4 space-y-4">{expired.rows.map((r) => <Card key={r.id} r={r} kind="expired" />)}</ul>
      </>)}

      <h2 className="mt-14 text-xl">Recently handled</h2>
      <ul className="mt-4 text-sm divide-y divide-champagne border-y border-champagne">
        {recent.rows.map((r) => (
          <li key={r.id} className="py-3 flex flex-wrap gap-x-6 gap-y-1 justify-between">
            <span>{r.reference} · {r.full_name} · {when(r.starts_at)}</span>
            <span className={r.status === "confirmed" ? "text-bronze-dark" : "text-red-800"}>{r.status}</span>
          </li>
        ))}
        {recent.rows.length === 0 && <li className="py-3 text-stone">None yet.</li>}
      </ul>
    </div>
  );
}
