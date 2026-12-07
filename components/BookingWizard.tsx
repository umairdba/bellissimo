"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { holdAppointment, quoteBooking, type QuoteResult } from "@/lib/actions/booking";
import { addDays, atLocal, localDate, TZ } from "@/lib/time";
import { duration, pkr, to12h } from "@/lib/format";

export interface WizardService { id: number; slug: string; name: string; price: number; duration: number }
export interface WizardPackage { id: number; name: string; description: string | null; price: number; regular: number; saving: number; services: { id: number; name: string }[] }
export interface WizardCategory { id: number; audience: "men" | "women"; name: string; services: WizardService[] }
interface Slot { time: string; staffIds: number[]; offerPct?: number }
interface Staff { id: number; name: string }

const STEPS = ["Services", "Date & time", "Your details", "Review"];
const field = "w-full bg-transparent border-0 border-b border-ink/40 py-3 text-base focus:border-bronze focus:outline-none";

export function BookingWizard({ categories, advance, initialSlug, packages = [], initialStaff = null, initialQuick = 0 }: { initialQuick?: number;  categories: WizardCategory[]; advance: number; initialSlug?: string; packages?: WizardPackage[]; initialStaff?: Staff | null }) {
  const router = useRouter();
  const all = useMemo(() => categories.flatMap((c) => c.services), [categories]);
  const [step, setStep] = useState(0);
  const [audience, setAudience] = useState<"men" | "women" | "packages">(categories.some((c) => c.audience === "men") ? "men" : "women");
  const [picked, setPicked] = useState<number[]>(() => { const s = all.find((x) => x.slug === initialSlug); return s ? [s.id] : []; });
  const [date, setDate] = useState<string>("");
  const [staffId, setStaffId] = useState<number | null>(initialStaff?.id ?? null);
  const [staffOptions, setStaffOptions] = useState<Staff[]>(initialStaff ? [initialStaff] : []);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [time, setTime] = useState("");
  const [slotError, setSlotError] = useState("");
  const [quickWin, setQuickWin] = useState<number>(0);
  const [later, setLater] = useState<string | null>(null);
  const [clock, setClock] = useState("");
  const [form, setForm] = useState({ name: "", phone: "", email: "", notes: "" });
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  const [packageId, setPackageId] = useState<number | null>(null);
  const [dismissed, setDismissed] = useState<number[]>([]);
  const [voucherInput, setVoucherInput] = useState("");
  const [voucher, setVoucher] = useState<string | null>(null);
  const [voucherError, setVoucherError] = useState("");
  const [quote, setQuote] = useState<QuoteResult | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  const chosen = all.filter((s) => picked.includes(s.id));
  const total = chosen.reduce((n, s) => n + s.price, 0);
  const mins = chosen.reduce((n, s) => n + s.duration, 0);
  const q = quote && quote.ok ? quote : null;
  const grand = q ? q.total : total;
  const payNow = q ? q.advance : Math.min(advance, total);
  const today = localDate(new Date());
  const days = useMemo(() => Array.from({ length: 14 }, (_, i) => addDays(today, i)), [today]);

  // "Book right now": the buttons search today from this moment; ?now=30|60|120 on the link starts it for the customer
  const startQuick = (w: number) => { setQuickWin(w); setDate(today); setTime(""); setSlots(null); setLater(null); };
  const wantsQuick = useRef(initialQuick);
  useEffect(() => { if (step === 1 && wantsQuick.current && picked.length > 0) { startQuick(wantsQuick.current); wantsQuick.current = 0; } }, [step]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setClock(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(new Date())); }, [step, quickWin]);

  const toggle = (id: number) => { setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); setTime(""); setSlots(null); };

  // an applied package only stays while all of its services are still selected
  useEffect(() => {
    if (packageId === null) return;
    const p = packages.find((x) => x.id === packageId);
    if (!p || !p.services.every((sv) => picked.includes(sv.id))) setPackageId(null);
  }, [picked, packageId, packages]);

  // best package to offer: at least two of its services are already picked
  const suggestion = useMemo(() => packages
    .filter((p) => p.id !== packageId && !dismissed.includes(p.id) && p.services.filter((sv) => picked.includes(sv.id)).length >= 2)
    .sort((a, b) => b.saving - a.saving)[0] ?? null, [packages, packageId, dismissed, picked]);
  useEffect(() => {
    const d = dialogRef.current;
    if (!d) return;
    if (suggestion && step === 0 && !d.open) d.showModal();
    if ((!suggestion || step !== 0) && d.open) d.close();
  }, [suggestion, step]);
  const takePackage = (p: WizardPackage) => { setPicked((cur) => [...new Set([...cur, ...p.services.map((x) => x.id)])]); setPackageId(p.id); setTime(""); setSlots(null); };

  // live, server-computed price (same function the booking uses)
  useEffect(() => {
    if (picked.length === 0) { setQuote(null); return; }
    let cancelled = false;
    const t = setTimeout(() => {
      quoteBooking({ serviceIds: picked, packageId, voucher, phone: step >= 2 ? form.phone : undefined, email: step >= 2 ? form.email : undefined, date: date && time ? date : undefined, time: date && time ? time : undefined }).then((r) => {
        if (cancelled) return;
        if (!r.ok && r.voucherError && voucher) { setVoucher(null); setVoucherError(r.error); return; }
        setQuote(r);
      }).catch(() => { if (!cancelled) setQuote(null); });
    }, 250);
    return () => { cancelled = true; clearTimeout(t); };
  }, [picked, packageId, voucher, step, form.phone, form.email, date, time]);

  const applyVoucher = () => {
    const code = voucherInput.trim();
    if (!code) return;
    setVoucherError("");
    quoteBooking({ serviceIds: picked, packageId, voucher: code, phone: form.phone, email: form.email }).then((r) => {
      if (r.ok) { setVoucher(code); setVoucherInput(""); } else setVoucherError(r.error);
    });
  };

  useEffect(() => {
    if (step !== 1 || !date || picked.length === 0) return;
    let cancelled = false;
    setSlots(null); setSlotError("");
    fetch(`/api/slots?date=${date}&services=${picked.join(",")}${staffId ? `&staff=${staffId}` : ""}${quickWin ? `&quick=${quickWin}` : ""}`)
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        if (d.error) { setSlotError(d.error); setSlots([]); return; }
        setLater(d.later ?? null); setSlots(d.slots); if (!staffId) setStaffOptions(d.staff);
        setTime((t) => (d.slots.some((s: Slot) => s.time === t) ? t : ""));
      })
      .catch(() => { if (!cancelled) { setSlotError("Could not load times. Please try again."); setSlots([]); } });
    return () => { cancelled = true; };
  }, [step, date, picked, staffId, quickWin]);

  const label = (d: string) => {
    const dt = atLocal(d, "12:00");
    return { wd: new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short" }).format(dt), day: new Intl.DateTimeFormat("en-GB", { timeZone: TZ, day: "numeric", month: "short" }).format(dt) };
  };

  const canNext = [picked.length > 0, !!date && !!time, form.name.trim().length > 1 && form.phone.trim().length >= 10 && /\S+@\S+\.\S+/.test(form.email), true][step];

  const submit = () => {
    setError("");
    start(async () => {
      const r = await holdAppointment({ quick: quickWin > 0, serviceIds: picked, staffId, date, time, packageId, voucher, ...form });
      if (r.ok) router.push(`/booking/${r.token}`);
      else { setError(r.error); }
    });
  };

  const Summary = (
    <aside className="lg:sticky lg:top-28 self-start border border-champagne bg-cream/60 p-6 text-sm">
      <h2 className="font-[family-name:var(--font-display)] text-xl">Your booking</h2>
      {chosen.length === 0 ? <p className="mt-3 text-stone">No services selected yet.</p> : (
        <>
          <ul className="mt-4 space-y-2">{chosen.map((s) => <li key={s.id} className="flex justify-between gap-4"><span>{s.name}</span><span>{pkr(s.price)}</span></li>)}</ul>
          <p className="mt-3 text-xs text-stone">About {duration(mins)} in total</p>
          {date && time && <p className="mt-3">{label(date).wd} {label(date).day}, {to12h(time)}</p>}
          <dl className="mt-5 pt-4 border-t border-ink/20 space-y-1.5">
            {q && q.lines.length > 0 && <div className="flex justify-between"><dt>Subtotal</dt><dd>{pkr(q.subtotal)}</dd></div>}
            {q?.lines.map((l) => <div key={l.key} className="flex justify-between gap-4 text-bronze-dark"><dt>{l.label}</dt><dd className="whitespace-nowrap">− {pkr(l.amount)}</dd></div>)}
            <div className="flex justify-between"><dt>Total</dt><dd>{pkr(grand)}</dd></div>
            <div className="flex justify-between font-medium"><dt>Pay now (advance)</dt><dd>{pkr(payNow)}</dd></div>
            <div className="flex justify-between text-stone"><dt>Pay at salon</dt><dd>{pkr(grand - payNow)}</dd></div>
          </dl>
          {q?.notes.map((n) => <p key={n} className="mt-3 text-xs text-stone">{n}</p>)}
          {q?.loyalty && q.loyalty.visits > 0 && <p className="mt-3 text-xs text-stone">{q.loyalty.nextIsReward ? "This visit earns your loyalty reward." : `Loyalty: ${q.loyalty.stamps} of ${q.loyalty.every} visits. ${q.loyalty.untilReward} more for a reward.`}</p>}
        </>
      )}
    </aside>
  );

  return (
    <div className="grid gap-12 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div>
        <ol className="flex gap-4 sm:gap-8 text-xs tracking-[0.12em] uppercase mb-10 flex-wrap" aria-label="Progress">
          {STEPS.map((s, i) => (
            <li key={s} aria-current={i === step ? "step" : undefined} className={`pb-2 whitespace-nowrap border-b-2 ${i === step ? "border-ink text-ink" : i < step ? "border-bronze text-bronze-dark" : "border-transparent text-stone"}`}>{i + 1}. {s}</li>
          ))}
        </ol>

        {step === 0 && (
          <section aria-label="Choose services">
            <div className="flex gap-6 text-sm border-b border-champagne mb-6" role="tablist" aria-label="Menu">
              {([...(["men", "women"] as const).filter((a) => categories.some((c) => c.audience === a)), ...(packages.length ? (["packages"] as const) : [])]).map((a) => (
                <button key={a} role="tab" aria-selected={audience === a} onClick={() => setAudience(a)} className={`pb-3 ${audience === a ? "border-b-2 border-ink" : "text-stone"}`}>{a === "men" ? "Men" : a === "women" ? "Women" : "Packages"}</button>
              ))}
            </div>
            {!categories.some((c) => c.audience === "women") && <p className="text-xs text-stone mb-6">Women&rsquo;s services will be available to book online once the menu and prices are confirmed. Please call the salon in the meantime.</p>}
            {audience === "packages" && (
              <ul className="mb-8 space-y-4">
                {packages.map((p) => (
                  <li key={p.id} className="border border-champagne p-5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2"><h3 className="font-[family-name:var(--font-display)] text-xl">{p.name}</h3>
                      <p><span className="font-[family-name:var(--font-display)] text-lg">{pkr(p.price)}</span> <s className="text-stone text-sm ml-2">{pkr(p.regular)}</s></p></div>
                    <p className="mt-1 text-sm text-stone">{p.services.map((x) => x.name).join(" · ")}</p>
                    {p.description && <p className="mt-2 text-sm">{p.description}</p>}
                    <p className="mt-3 flex items-center justify-between gap-3"><span className="text-sm text-bronze-dark">You save {pkr(p.saving)}</span>
                      <button type="button" onClick={() => takePackage(p)} disabled={packageId === p.id} className="btn btn-line !min-h-10">{packageId === p.id ? "Selected" : "Choose package"}</button></p>
                  </li>
                ))}
              </ul>
            )}
            {categories.filter((c) => c.audience === audience).map((c) => (
              <fieldset key={c.id} className="mb-8">
                <legend className="font-[family-name:var(--font-display)] text-xl pb-2 border-b border-ink w-full">{c.name}</legend>
                {c.services.map((s) => (
                  <label key={s.id} className="flex items-center gap-4 py-3.5 border-b border-champagne cursor-pointer">
                    <input type="checkbox" checked={picked.includes(s.id)} onChange={() => toggle(s.id)} className="size-5 accent-[#a04a08]" />
                    <span className="flex-1">{s.name}<span className="block text-xs text-stone">Approx. {duration(s.duration)}</span></span>
                    <span className="font-[family-name:var(--font-display)]">{pkr(s.price)}</span>
                  </label>
                ))}
              </fieldset>
            ))}
          </section>
        )}

        {step === 1 && (
          <section aria-label="Choose date and time">
            <div className="border border-ink/30 bg-cream p-4 mb-8" data-quick>
              <h2 className="text-xl">Need a chair now?</h2>
              <p className="text-sm text-stone mt-1">We&rsquo;ll look for the first free time from this moment{clock ? ` (it is ${clock} at the salon)` : ""}.</p>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Book right now">
                {([[30, "Next 30 minutes"], [60, "Next 1 hour"], [120, "Next 2 hours"]] as const).map(([w, l]) => (
                  <button key={w} type="button" onClick={() => startQuick(w)} aria-pressed={quickWin === w} className={`min-h-11 px-4 border text-sm ${quickWin === w ? "bg-ink text-ivory border-ink" : "border-ink/40 hover:border-bronze"}`}>{l}</button>
                ))}
              </div>
              {quickWin > 0 && slots && slots.length > 0 && <p className="mt-3 text-sm" role="status">Free in the next {quickWin === 30 ? "30 minutes" : quickWin === 60 ? "hour" : "2 hours"}. Tap a time to continue.</p>}
              {quickWin > 0 && slots && slots.length === 0 && !slotError && (
                <p className="mt-3 text-sm" role="status">Nothing free in that window{later ? <> &mdash; the next free time today is <strong>{to12h(later)}</strong></> : ""}. Try a longer window, <button type="button" className="underline underline-offset-4" onClick={() => { setQuickWin(0); setTime(""); }}>see all of today</button>, or pick another day below.</p>
              )}
            </div>
            <h2 className="text-2xl">Pick a day</h2>
            <ul className="mt-5 flex gap-2 overflow-x-auto pb-2 -mx-1 px-1">
              {days.map((d) => { const l = label(d); return (
                <li key={d}><button onClick={() => { setQuickWin(0); setDate(d); setTime(""); }} aria-pressed={date === d} className={`min-w-[4.5rem] border px-3 py-3 text-center ${date === d ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>
                  <span className="block text-[0.65rem] uppercase tracking-widest opacity-70">{l.wd}</span><span className="block text-sm mt-1">{l.day}</span></button></li>
              ); })}
            </ul>
            <label className="mt-4 inline-block text-xs text-stone">Another date: <input type="date" min={today} max={addDays(today, 30)} value={date} onChange={(e) => { setQuickWin(0); setDate(e.target.value); setTime(""); }} className="ml-2 border-b border-ink/40 bg-transparent" /></label>

            {staffOptions.length > 1 || staffId ? (
              <div className="mt-8">
                <label htmlFor="staff" className="eyebrow">Stylist</label>
                <select id="staff" value={staffId ?? ""} onChange={(e) => { setStaffId(e.target.value ? Number(e.target.value) : null); setTime(""); }} className={field}>
                  <option value="">Any available</option>
                  {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                </select>
              </div>
            ) : null}

            <h2 className="text-2xl mt-10">Available times</h2>
            {!date && <p className="mt-4 text-stone text-sm">Choose a day to see available times.</p>}
            {date && slots === null && <p className="mt-4 text-stone text-sm" role="status">Checking availability…</p>}
            {slotError && <p className="mt-4 text-red-800 text-sm" role="alert">{slotError}</p>}
            {date && slots && slots.length === 0 && !slotError && <p className="mt-4 text-stone text-sm">No times left on this day for the selected services. Please try another day, or <a href="/waitlist" className="underline underline-offset-4">join the waiting list</a> and we&rsquo;ll message you if a time opens.</p>}
            {slots && slots.length > 0 && (
              <ul className="mt-5 grid grid-cols-3 sm:grid-cols-4 gap-2">
                {slots.map((s) => (
                  <li key={s.time}><button onClick={() => { setTime(s.time); if (quickWin) setStep(2); }} aria-pressed={time === s.time} className={`w-full min-h-11 border text-sm ${time === s.time ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>{to12h(s.time)}{s.offerPct ? <span className="block text-[0.7rem] text-bronze-dark">{s.offerPct}% off</span> : null}</button></li>
                ))}
              </ul>
            )}
          </section>
        )}

        {step === 2 && (
          <section aria-label="Your details" className="space-y-6 max-w-lg">
            <h2 className="text-2xl">Your details</h2>
            <div><label className="eyebrow" htmlFor="n">Full name</label><input id="n" className={field} autoComplete="name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><label className="eyebrow" htmlFor="p">Mobile number</label><input id="p" className={field} type="tel" inputMode="tel" autoComplete="tel" placeholder="0300 0000001" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></div>
            <div><label className="eyebrow" htmlFor="e">Email</label><input id="e" className={field} type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></div>
            <div><label className="eyebrow" htmlFor="no">Notes (optional)</label><textarea id="no" rows={3} maxLength={500} className={field} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></div>
            <div>
              <label className="eyebrow" htmlFor="v">Voucher or gift code (optional)</label>
              {voucher ? (
                <p className="mt-2 flex items-center justify-between gap-4 border border-bronze/40 bg-cream px-4 py-3 text-sm"><span>Code <strong>{voucher}</strong> applied</span><button type="button" onClick={() => { setVoucher(null); setVoucherError(""); }} className="underline">Remove</button></p>
              ) : (
                <div className="flex gap-3 items-end"><input id="v" className={field} autoComplete="off" autoCapitalize="characters" maxLength={24} value={voucherInput} onChange={(e) => setVoucherInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyVoucher(); } }} />
                  <button type="button" onClick={applyVoucher} className="btn btn-line !min-h-11">Apply</button></div>
              )}
              {voucherError && <p role="alert" className="mt-2 text-sm text-red-800">{voucherError}</p>}
            </div>
            <p className="text-xs text-stone">No account needed. We use these details only to manage your booking.</p>
          </section>
        )}

        {step === 3 && (
          <section aria-label="Review" className="max-w-lg">
            <h2 className="text-2xl">Review &amp; continue</h2>
            <dl className="mt-6 text-sm space-y-3">
              <div className="flex justify-between gap-6"><dt className="text-stone">When</dt><dd>{label(date).wd} {label(date).day}, {to12h(time)}</dd></div>
              <div className="flex justify-between gap-6"><dt className="text-stone">Name</dt><dd>{form.name}</dd></div>
              <div className="flex justify-between gap-6"><dt className="text-stone">Mobile</dt><dd>{form.phone}</dd></div>
              <div className="flex justify-between gap-6"><dt className="text-stone">Email</dt><dd>{form.email}</dd></div>
            </dl>
            <p className="mt-8 border border-bronze/40 bg-cream p-4 text-sm leading-relaxed">
              Next you will see our payment details. Transfer <strong>{pkr(payNow)}</strong> and send us the receipt on WhatsApp <strong>within 15 minutes</strong> to keep your time. Your appointment is confirmed once we verify the payment. The remaining <strong>{pkr(grand - payNow)}</strong> is paid at the salon.
            </p>
            {error && <p role="alert" className="mt-4 text-red-800 text-sm">{error}</p>}
          </section>
        )}

        <div className="mt-10 flex gap-3">
          {step > 0 && <button onClick={() => { setStep(step - 1); setError(""); }} className="btn btn-line">Back</button>}
          {step < 3
            ? <button onClick={() => setStep(step + 1)} disabled={!canNext} className="btn btn-solid disabled:opacity-40 disabled:cursor-not-allowed">Continue</button>
            : <button onClick={submit} disabled={pending} className="btn btn-solid">{pending ? "Reserving…" : `Reserve & pay ${pkr(payNow)}`}</button>}
        </div>
      </div>
      {Summary}
      <dialog ref={dialogRef} aria-labelledby="pk-t" onClose={() => { if (suggestion) setDismissed((d) => [...d, suggestion.id]); }} className="m-auto w-[min(92vw,28rem)] border border-ink bg-ivory p-7 backdrop:bg-ink/50">
        {suggestion && (
          <div>
            <p className="eyebrow">Package offer</p>
            <h2 id="pk-t" className="mt-2 text-2xl">{suggestion.name}</h2>
            <p className="mt-2 text-sm text-stone">{suggestion.services.map((x) => x.name).join(" · ")}</p>
            <p className="mt-4"><span className="font-[family-name:var(--font-display)] text-2xl">{pkr(suggestion.price)}</span> <s className="ml-2 text-stone">{pkr(suggestion.regular)}</s></p>
            <p className="mt-1 text-sm text-bronze-dark">Save {pkr(suggestion.saving)}{suggestion.services.some((x) => !picked.includes(x.id)) ? " by adding the remaining services" : ""}.</p>
            <div className="mt-6 flex flex-wrap gap-3">
              <button type="button" className="btn btn-solid" onClick={() => { takePackage(suggestion); dialogRef.current?.close(); }}>Use this package</button>
              <button type="button" className="btn btn-line" onClick={() => dialogRef.current?.close()}>No thanks</button>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
