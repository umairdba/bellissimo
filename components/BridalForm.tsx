"use client";
import { useState } from "react";
import { sendBridalAction } from "@/lib/actions/bridal";

const field = "w-full bg-transparent border-0 border-b border-ink/40 py-3 text-base focus:border-bronze focus:outline-none";
export function BridalForm({ services, budgets, minDate, whatsapp }: { services: readonly string[]; budgets: readonly string[]; minDate: string; whatsapp: string | null }) {
  const [state, setState] = useState<{ ok: boolean; error?: string } | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    setBusy(true); setState(null);
    const r = await sendBridalAction({ name: String(f.get("name") ?? ""), phone: String(f.get("phone") ?? ""), date: String(f.get("date") ?? ""), party: String(f.get("party") ?? ""), services: f.getAll("services").map(String), trial: f.get("trial") === "yes", budget: String(f.get("budget") ?? ""), notes: String(f.get("notes") ?? ""), website: String(f.get("website") ?? "") });
    setState(r.ok ? { ok: true } : { ok: false, error: r.error }); setBusy(false);
  }
  if (state?.ok) return (
    <div role="status" className="border border-champagne bg-cream p-6 max-w-xl">
      <p className="text-xl">Thank you, we&rsquo;ve got your enquiry.</p>
      <p className="mt-2">Our bridal team will message you on WhatsApp shortly with availability and a plan for your day.</p>
      {whatsapp && <p className="mt-4"><a className="btn btn-line" href={`https://wa.me/${whatsapp.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">Chat with us now</a></p>}
    </div>
  );
  return (
    <form onSubmit={submit} className="space-y-6 max-w-xl" noValidate>
      <div><label className="eyebrow" htmlFor="b-name">Your name</label><input id="b-name" name="name" required autoComplete="name" className={field} /></div>
      <div><label className="eyebrow" htmlFor="b-phone">Mobile (WhatsApp)</label><input id="b-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required className={field} placeholder="0300 0000001" /></div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div><label className="eyebrow" htmlFor="b-date">Wedding date</label><input id="b-date" name="date" type="date" min={minDate} required className={field} /></div>
        <div><label className="eyebrow" htmlFor="b-party">People to style</label><input id="b-party" name="party" type="number" min={1} max={25} defaultValue={1} required className={field} /></div>
      </div>
      <fieldset><legend className="eyebrow">What would you like help with?</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">{services.map((s) => <label key={s} className="flex items-center gap-3 min-h-11"><input type="checkbox" name="services" value={s} className="h-5 w-5 accent-[var(--color-bronze)]" />{s}</label>)}</div>
      </fieldset>
      <label className="flex items-center gap-3 min-h-11"><input type="checkbox" name="trial" value="yes" className="h-5 w-5 accent-[var(--color-bronze)]" />I&rsquo;d like a trial session first</label>
      <div><label className="eyebrow" htmlFor="b-budget">Budget (optional)</label><select id="b-budget" name="budget" className={field} defaultValue=""><option value="">Prefer to discuss</option>{budgets.map((b) => <option key={b} value={b}>{b}</option>)}</select></div>
      <div><label className="eyebrow" htmlFor="b-notes">Anything else? (optional)</label><textarea id="b-notes" name="notes" rows={3} maxLength={800} className={field} placeholder="Look you have in mind, venue, timing…" /></div>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {state && !state.ok && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
      <button className="btn btn-solid" disabled={busy}>{busy ? "Sending…" : "Send my bridal enquiry"}</button>
    </form>
  );
}
