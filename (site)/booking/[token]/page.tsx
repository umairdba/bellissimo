import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getBookingByToken } from "@/lib/booking";
import { getPaymentMethods, getReceiptWhatsapp, getSalon } from "@/lib/settings";
import { fmtDate, fmtTime } from "@/lib/time";
import { duration, pkr, prettyPhone } from "@/lib/format";
import { Countdown } from "@/components/Countdown";
import { ReceiptSentButton } from "@/components/ReceiptSentButton";
import { SampleBadge } from "@/components/Badge";
import { SelfService } from "@/components/SelfService";
import { ReviewForm } from "@/components/ReviewForm";
import { selfServiceCutoffHours } from "@/lib/customer";
import { pool } from "@/lib/db";

export const metadata: Metadata = { title: "Your booking", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function BookingPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const b = await getBookingByToken(token);
  if (!b) notFound();
  const [salon, pm, wa] = await Promise.all([getSalon(), getPaymentMethods(), getReceiptWhatsapp()]);
  const cutoff = await selfServiceCutoffHours();
  const googleUrl = (await pool.query<{ value: string | null }>("SELECT value FROM settings WHERE key = 'google.review_url'")).rows[0]?.value ?? null;
  const canChange = b.status === "confirmed" && !b.pendingRequest?.status.startsWith("pending") && b.startsAt.getTime() - Date.now() >= cutoff * 3_600_000;
  const remaining = b.total - b.advance;
  const mins = b.services.reduce((n, s) => n + s.duration, 0);

  const waText = `Assalam o Alaikum, I have paid the advance of ${pkr(b.advance)} for booking ${b.reference} (${b.customer.name}) on ${fmtDate(b.startsAt)}, ${fmtTime(b.startsAt)}. Please find my payment receipt attached.`;
  const waLink = wa.number ? `https://wa.me/${wa.number}?text=${encodeURIComponent(waText)}` : null;
  const waDisplay = wa.number ? `+${wa.number.replace(/^(\d{2})(\d{3})(\d+)$/, "$1 $2 $3")}` : "";

  const heading: Record<string, [string, string]> = {
    held: ["Complete your payment", "Your time is reserved while the timer runs. Your booking is confirmed once we verify your receipt."],
    payment_submitted: ["Thank you. We’re checking your payment", "We will confirm your appointment as soon as we have verified your receipt. We keep your time reserved while we check. You can keep this page or come back to it with the same link."],
    confirmed: ["Your appointment is confirmed", "Thank you. We look forward to seeing you."],
    rejected: ["We couldn’t verify your payment", "Your time slot has been released."],
    expired: ["This reservation expired", "The 15-minute window ended and the time slot was released."],
    cancelled: ["This booking was cancelled", ""],
    completed: ["Appointment completed", ""],
    no_show: ["Missed appointment", ""],
  };
  const [h, sub] = heading[b.status] ?? ["Your booking", ""];

  return (
    <div className="wrap pt-14 md:pt-20 max-w-4xl mx-0 md:mx-auto">
      <p className="eyebrow">Booking {b.reference}</p>
      <h1 className="mt-4 text-3xl md:text-5xl leading-tight">{h}</h1>
      {sub && <p className="mt-4 text-stone max-w-xl">{sub}</p>}

      {b.status === "rejected" && b.payment?.rejectReason && <p className="mt-6 border border-red-800/30 bg-red-50 p-4 text-sm text-red-900">Reason: {b.payment.rejectReason}</p>}
      {b.status === "completed" && <p className="mt-6 text-sm">Enjoyed your visit? <Link href="/book" className="underline underline-offset-4">Book your next one</Link>.</p>}
      {(b.status === "rejected" || b.status === "expired") && <p className="mt-8"><Link href="/book" className="btn btn-solid">Book again</Link></p>}

      {b.status === "held" && b.holdExpiresAt && (
        <p className="mt-8 inline-block border border-bronze/50 bg-cream px-5 py-3 text-sm">Time left to send your receipt: <strong className="text-lg ml-1"><Countdown until={b.holdExpiresAt.toISOString()} /></strong></p>
      )}

      <div className="mt-12 grid gap-12 grid-cols-[minmax(0,1fr)] md:grid-cols-[minmax(0,1fr)_20rem]">
        <div>
          {b.status === "held" && (
            <>
              <h2 className="text-2xl">1. Send {pkr(b.advance)}</h2>
              {pm.placeholder && <p className="mt-3 border border-bronze/50 bg-cream p-3 text-xs"><SampleBadge>Demo details</SampleBadge> These payment details are placeholders and must be replaced by the salon before going live.</p>}
              <ul className="mt-4 space-y-4 text-sm">
                {pm.bank_transfer.enabled && <li className="border border-champagne p-4"><p className="font-medium">Bank transfer</p><p className="text-stone mt-1">{pm.bank_transfer.bank}</p><p>Account title: {pm.bank_transfer.account_title}</p><p>IBAN: <span className="tabular-nums">{pm.bank_transfer.iban}</span></p></li>}
                {pm.easypaisa.enabled && <li className="border border-champagne p-4"><p className="font-medium">Easypaisa</p><p>{pm.easypaisa.number} · {pm.easypaisa.account_title}</p></li>}
                {pm.jazzcash.enabled && <li className="border border-champagne p-4"><p className="font-medium">JazzCash</p><p>{pm.jazzcash.number} · {pm.jazzcash.account_title}</p></li>}
              </ul>
              <h2 className="mt-10 text-2xl">2. Send us the receipt on WhatsApp</h2>
              <p className="mt-3 text-sm text-stone leading-relaxed">Share a screenshot of your payment with us{waDisplay && <> on <strong className="text-ink">{waDisplay}</strong></>}. Please include your booking reference <strong className="text-ink">{b.reference}</strong>; the button below fills it in for you.</p>
              {waLink && <p className="mt-5"><a href={waLink} target="_blank" rel="noopener noreferrer" className="btn btn-solid">Open WhatsApp &amp; send receipt</a></p>}
              {wa.placeholder && <p className="mt-3 text-xs text-stone">The WhatsApp number is a placeholder until the salon confirms it.</p>}
              <h2 className="mt-10 text-2xl">3. Tell us it’s on its way</h2>
              <p className="mt-3 mb-5 text-sm text-stone">Once you have sent the receipt, tap this so we can look out for it. We hold your slot while we verify.</p>
              <ReceiptSentButton token={token} />
              <p className="mt-8 text-xs text-stone leading-relaxed">{salon.policyText}</p>
            </>
          )}
          {b.status === "payment_submitted" && b.payment && (
            <div className="space-y-4 text-sm text-stone">
              <p>If you haven’t sent your receipt yet, please send it on WhatsApp so we can verify it.</p>
              {waLink && <p><a href={waLink} target="_blank" rel="noopener noreferrer" className="btn btn-line">Open WhatsApp</a></p>}
              <p>Questions? Call <a className="underline" href={`tel:${salon.phone}`}>{prettyPhone(salon.phone)}</a> and quote {b.reference}.</p>
            </div>
          )}
          {b.status === "completed" && b.hasFinalReceipt && <Link href={`/booking/${token}/receipt?type=final`} className="btn btn-line">View final receipt</Link>}
          {b.status === "confirmed" && (
            <div className="space-y-4">
              <p className="text-sm">Please bring your reference <strong>{b.reference}</strong>. Pay the remaining <strong>{pkr(remaining)}</strong> at the salon after your service.</p>
              {b.receiptNo && <Link href={`/booking/${token}/receipt`} className="btn btn-line">View receipt</Link>}
              {b.pendingRequest?.status === "pending" && <p role="status" className="border border-bronze/40 bg-cream p-4 text-sm">Your request to {b.pendingRequest.kind === "cancel" ? "cancel" : "change the time"} is with the salon. We will confirm shortly.</p>}
              {b.pendingRequest?.status === "declined" && <p className="text-sm text-stone">The salon could not make your requested change, so your booking stays as it is. Please call us if you need help.</p>}
              {canChange && <SelfService token={token} serviceIds={b.services.map((s) => s.id)} staffId={b.staffId} cutoffHours={cutoff} />}
              {b.pendingRequest?.status !== "pending" && !canChange && <p className="text-xs text-stone">To change this booking, please call the salon.</p>}
            </div>
          )}
          {b.status === "completed" && !b.hasReview && <ReviewForm token={token} defaultName={b.customer.name} googleUrl={googleUrl} />}
          {b.status === "completed" && b.hasReview && <p role="status" className="mt-6 text-sm">Thank you for your review. It appears on our reviews page once the salon has approved it.{googleUrl && <> <a className="underline" href={googleUrl} target="_blank" rel="noopener noreferrer">Share it on Google too</a>.</>}</p>}
        </div>

        <aside className="self-start border border-champagne bg-cream/60 p-6 text-sm">
          <h2 className="font-[family-name:var(--font-display)] text-xl">Summary</h2>
          <p className="mt-3">{fmtDate(b.startsAt)}<br />{fmtTime(b.startsAt)} · about {duration(mins)}</p>
          <p className="text-stone mt-1">with {b.staffName}</p>
          <ul className="mt-4 space-y-1.5">{b.services.map((s) => <li key={s.name} className="flex justify-between gap-4"><span>{s.name}</span><span>{pkr(s.price)}</span></li>)}</ul>
          <dl className="mt-5 pt-4 border-t border-ink/20 space-y-1.5">
            {b.discountLines.length > 0 && <div className="flex justify-between"><dt>Subtotal</dt><dd>{pkr(b.subtotal)}</dd></div>}
            {b.discountLines.map((d) => <div key={d.label} className="flex justify-between gap-4 text-bronze-dark"><dt>{d.label}</dt><dd className="whitespace-nowrap">− {pkr(d.amount)}</dd></div>)}
            <div className="flex justify-between"><dt>Total</dt><dd>{pkr(b.total)}</dd></div>
            <div className="flex justify-between font-medium"><dt>Advance online</dt><dd>{pkr(b.advance)}</dd></div>
            <div className="flex justify-between text-stone"><dt>Pay at salon</dt><dd>{pkr(remaining)}</dd></div>
          </dl>
        </aside>
      </div>
    </div>
  );
}
