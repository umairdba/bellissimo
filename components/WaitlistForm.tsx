"use client";
import { useState } from "react";
import { joinWaitlistAction } from "@/lib/actions/customer";

const field = "w-full bg-transparent border-0 border-b border-ink/40 py-3 text-base focus:border-bronze focus:outline-none";
export function WaitlistForm({ services, minDate }: { services: { id: number; name: string }[]; minDate: string }) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null); const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); const f = new FormData(e.currentTarget);
    setBusy(true); setMsg(null);
    const r = await joinWaitlistAction({ name: String(f.get("name")), phone: String(f.get("phone")), serviceId: Number(f.get("serviceId")), date: String(f.get("date")), from: String(f.get("from")), to: String(f.get("to")), note: String(f.get("note")) });
    setMsg(r.ok ? { ok: true, text: r.message } : { ok: false, text: r.error }); setBusy(false);
  }
  if (msg?.ok) return <p role="status" className="border border-champagne bg-cream p-6">{msg.text}</p>;
  return (
    <form onSubmit={submit} className="space-y-5 max-w-xl" noValidate>
      <div><label className="eyebrow" htmlFor="w-name">Your name</label><input id="w-name" name="name" required autoComplete="name" className={field} /></div>
      <div><label className="eyebrow" htmlFor="w-phone">Mobile (WhatsApp)</label><input id="w-phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" required className={field} placeholder="03001234567" /></div>
      <div><label className="eyebrow" htmlFor="w-svc">Service</label><select id="w-svc" name="serviceId" required className={field}>{services.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="grid gap-5 sm:grid-cols-3">
        <div><label className="eyebrow" htmlFor="w-date">Day</label><input id="w-date" name="date" type="date" min={minDate} required className={field} /></div>
        <div><label className="eyebrow" htmlFor="w-from">Earliest (optional)</label><input id="w-from" name="from" type="time" className={field} /></div>
        <div><label className="eyebrow" htmlFor="w-to">Latest (optional)</label><input id="w-to" name="to" type="time" className={field} /></div>
      </div>
      <div><label className="eyebrow" htmlFor="w-note">Anything we should know (optional)</label><input id="w-note" name="note" maxLength={200} className={field} /></div>
      {msg && !msg.ok && <p role="alert" className="text-sm text-red-800">{msg.text}</p>}
      <button className="btn btn-solid" disabled={busy}>{busy ? "Adding…" : "Put me on the waiting list"}</button>
    </form>
  );
}
