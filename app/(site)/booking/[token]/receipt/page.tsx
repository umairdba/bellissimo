import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pool } from "@/lib/db";
import { getSalon } from "@/lib/settings";
import { pkr } from "@/lib/format";
import { PrintButton } from "@/components/PrintButton";

export const metadata: Metadata = { title: "Receipt", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

interface Payload {
  reference: string; customer: string; staff: string; services: { name: string; price: number }[];
  date: string; time: string; subtotal?: number; discounts?: { label: string; amount: number }[]; balancePaid?: number; total: number; advance: number; remaining: number; method: string | null; transactionRef: string | null; status: string;
}

export default async function Receipt({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ type?: string }> }) {
  const { token } = await params;
  const type = (await searchParams).type === "final" ? "final" : "advance";
  if (!/^[0-9a-f]{48}$/.test(token)) notFound();
  const { rows } = await pool.query<{ receipt_no: string; issued_at: string; payload: Payload }>(
    `SELECT r.receipt_no, r.issued_at, r.payload FROM receipts r JOIN appointments a ON a.id = r.appointment_id
      WHERE a.access_token = $1 AND r.type = $2::receipt_type`, [token, type]);
  const r = rows[0];
  if (!r) notFound();
  const salon = await getSalon();
  const p = r.payload;
  return (
    <div className="wrap pt-14 pb-10 max-w-xl mx-0 md:mx-auto">
      <article className="border border-ink p-8 md:p-10 bg-white/50 print:border-0">
        <header className="text-center border-b border-ink pb-6">
          <p className="font-[family-name:var(--font-display)] text-3xl">{salon.name}</p>
          <p className="eyebrow mt-2">{type === "final" ? "Final receipt" : "Advance payment receipt"}</p>
          <p className="mt-3 text-xs text-stone">{salon.address}</p>
        </header>
        <dl className="mt-6 text-sm space-y-2">
          {[["Receipt no.", r.receipt_no], ["Booking reference", p.reference], ["Customer", p.customer], ["Date", p.date], ["Time", p.time], ["Stylist", p.staff],
            ["Payment method", (p.method ?? "—").replace("_", " ")], ["Transaction ref", p.transactionRef ?? "—"]].map(([k, v]) => (
            <div key={k} className="flex justify-between gap-6"><dt className="text-stone">{k}</dt><dd className="text-right capitalize-first">{v}</dd></div>
          ))}
        </dl>
        <ul className="mt-6 pt-4 border-t border-champagne text-sm space-y-1.5">{p.services.map((s) => <li key={s.name} className="flex justify-between"><span>{s.name}</span><span>{pkr(s.price)}</span></li>)}</ul>
        <dl className="mt-4 pt-4 border-t border-ink text-sm space-y-1.5">
          {(p.discounts?.length ?? 0) > 0 && <>
            <div className="flex justify-between"><dt>Services subtotal</dt><dd>{pkr(p.subtotal ?? p.total)}</dd></div>
            {p.discounts!.map((d) => <div key={d.label} className="flex justify-between text-stone"><dt>{d.label}</dt><dd>− {pkr(d.amount)}</dd></div>)}
          </>}
          <div className="flex justify-between"><dt>Total service amount</dt><dd>{pkr(p.total)}</dd></div>
          <div className="flex justify-between font-medium"><dt>Advance payment received</dt><dd>{pkr(p.advance)}</dd></div>
          {type === "final"
            ? <div className="flex justify-between"><dt>Balance paid at the salon</dt><dd>{pkr(p.balancePaid ?? 0)}</dd></div>
            : <div className="flex justify-between"><dt>Remaining balance (pay at salon)</dt><dd>{pkr(p.remaining)}</dd></div>}
          <div className="flex justify-between pt-2"><dt>Payment status</dt><dd className="font-medium">{p.status}</dd></div>
        </dl>
      </article>
      <div className="mt-6 flex gap-3 print:hidden"><PrintButton /></div>
    </div>
  );
}
