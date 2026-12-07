"use client";
import { useMemo, useState } from "react";
import { createManualAction } from "@/lib/actions/manage";
import { SlotPicker } from "./SlotPicker";
import { pkr, duration } from "@/lib/format";
import { field, L } from "./ui";

interface Svc { id: number; name: string; price: number; duration: number }
interface Cat { id: number; name: string; audience: string; services: Svc[] }

export function ManualBookingForm({ cats, today, maxDate }: { cats: Cat[]; today: string; maxDate: string }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [date, setDate] = useState(today);
  const [staff, setStaff] = useState("");
  const [adv, setAdv] = useState(false);
  const all = useMemo(() => cats.flatMap((c) => c.services), [cats]);
  const total = picked.reduce((n, id) => n + (all.find((s) => s.id === id)?.price ?? 0), 0);
  const mins = picked.reduce((n, id) => n + (all.find((s) => s.id === id)?.duration ?? 0), 0);
  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <form action={createManualAction} className="space-y-12">
      {picked.map((id) => <input key={id} type="hidden" name="serviceIds" value={id} />)}

      <section aria-labelledby="s1"><h2 id="s1" className="text-xl">1 · Services</h2>
        {cats.map((c) => (
          <fieldset key={c.id} className="mt-5">
            <legend className="eyebrow pb-1">{c.audience === "women" ? "Women" : "Men"} · {c.name}</legend>
            <div className="grid sm:grid-cols-2 gap-x-8">
              {c.services.map((s) => (
                <label key={s.id} className="flex items-center gap-3 py-2.5 border-b border-champagne cursor-pointer text-sm">
                  <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} className="size-5 accent-[#7a5c33]" />
                  <span className="flex-1">{s.name}<span className="block text-xs text-stone">{duration(s.duration)}</span></span><span>{pkr(s.price)}</span>
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        <p className="mt-4 text-sm" aria-live="polite">{picked.length ? <>Total <b>{pkr(total)}</b> · about {duration(mins)}</> : <span className="text-stone">Pick at least one service.</span>}</p>
      </section>

      <section aria-labelledby="s2"><h2 id="s2" className="text-xl">2 · Date &amp; time</h2>
        <div className="mt-4 max-w-xs"><L htmlFor="date">Date</L><input id="date" name="date" type="date" min={today} max={maxDate} value={date} onChange={(e) => setDate(e.target.value)} className={field} required /></div>
        <div className="mt-6"><SlotPicker date={date} services={picked} staffId={staff} onStaff={setStaff} /></div>
        <p className="mt-3 text-xs text-stone">Walk-ins can be booked for any free time from now. The online minimum-notice rule doesn&rsquo;t apply here.</p>
      </section>

      <section aria-labelledby="s3"><h2 id="s3" className="text-xl">3 · Customer</h2>
        <div className="mt-4 grid sm:grid-cols-2 gap-6 max-w-2xl">
          <div><L htmlFor="name">Full name</L><input id="name" name="name" className={field} required autoComplete="off" /></div>
          <div><L htmlFor="phone">Mobile number</L><input id="phone" name="phone" type="tel" inputMode="tel" placeholder="0300 0000001" className={field} required autoComplete="off" /></div>
          <div><L htmlFor="email">Email (optional)</L><input id="email" name="email" type="email" className={field} autoComplete="off" /></div>
          <div><L htmlFor="notes">Notes (optional)</L><input id="notes" name="notes" maxLength={500} className={field} /></div>
        </div>
      </section>

      <section aria-labelledby="s4"><h2 id="s4" className="text-xl">4 · Advance</h2>
        <label className="mt-3 flex items-start gap-3 text-sm cursor-pointer"><input type="checkbox" name="advanceReceived" checked={adv} onChange={(e) => setAdv(e.target.checked)} className="mt-0.5 size-5 accent-[#7a5c33]" />
          <span>The advance has already been received<span className="block text-xs text-stone">Leave unticked for a walk-in who pays everything at the salon. The booking is confirmed either way.</span></span></label>
        {adv && (
          <div className="mt-4 grid sm:grid-cols-2 gap-6 max-w-2xl">
            <div><L htmlFor="method">Received via</L><select id="method" name="method" className={field} defaultValue="cash"><option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="easypaisa">Easypaisa</option><option value="jazzcash">JazzCash</option></select></div>
            <div><L htmlFor="reference">Transaction ID (optional)</L><input id="reference" name="reference" maxLength={60} className={field} /></div>
          </div>
        )}
      </section>

      <button className="btn btn-solid" disabled={picked.length === 0}>Create booking</button>
    </form>
  );
}
