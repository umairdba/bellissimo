"use client";
import { useEffect, useState, useTransition } from "react";
import { requestCancel, requestReschedule, type Res } from "@/lib/actions/customer";
import { addDays, localDate } from "@/lib/time";
import { to12h } from "@/lib/format";

const field = "w-full bg-transparent border-0 border-b border-ink/40 py-2.5 text-base focus:border-bronze focus:outline-none";

export function SelfService({ token, serviceIds, staffId, cutoffHours }: { token: string; serviceIds: number[]; staffId: number; cutoffHours: number }) {
  const [mode, setMode] = useState<"" | "move" | "cancel">("");
  const [date, setDate] = useState(""); const [time, setTime] = useState(""); const [note, setNote] = useState("");
  const [slots, setSlots] = useState<string[] | null>(null);
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  const today = localDate(new Date());

  useEffect(() => {
    if (mode !== "move" || !date) return;
    let off = false; setSlots(null); setTime("");
    fetch(`/api/slots?date=${date}&services=${serviceIds.join(",")}&staff=${staffId}`).then((r) => r.json()).then((d) => { if (!off) setSlots(d.error ? [] : d.slots.map((s: { time: string }) => s.time)); }).catch(() => { if (!off) setSlots([]); });
    return () => { off = true; };
  }, [mode, date, serviceIds, staffId]);

  if (res?.ok) return <p role="status" className="border border-bronze/40 bg-cream p-4 text-sm">{res.message}</p>;
  const send = () => start(async () => setRes(mode === "cancel" ? await requestCancel(token, note) : await requestReschedule(token, date, time, note)));

  return (
    <section aria-labelledby="ss-h" className="mt-10 border-t border-champagne pt-8">
      <h2 id="ss-h" className="text-xl">Need to change your booking?</h2>
      <p className="mt-2 text-sm text-stone">You can ask for a new time or to cancel up to {cutoffHours} hours before. The salon approves each request; until then your booking stays as it is.</p>
      <div className="mt-4 flex gap-3">
        <button type="button" className="btn btn-line" aria-pressed={mode === "move"} onClick={() => { setMode("move"); setRes(null); }}>Ask for a new time</button>
        <button type="button" className="btn btn-line" aria-pressed={mode === "cancel"} onClick={() => { setMode("cancel"); setRes(null); }}>Ask to cancel</button>
      </div>
      {mode !== "" && (
        <div className="mt-6 max-w-md space-y-5">
          {mode === "move" && (<>
            <div><label className="eyebrow" htmlFor="ss-d">New date</label><input id="ss-d" type="date" min={today} max={addDays(today, 30)} value={date} onChange={(e) => setDate(e.target.value)} className={field} /></div>
            {date && slots === null && <p className="text-sm text-stone" role="status">Checking times…</p>}
            {slots && slots.length === 0 && <p className="text-sm text-stone">No free times that day. Try another date.</p>}
            {slots && slots.length > 0 && <ul className="grid grid-cols-3 gap-2">{slots.map((t) => <li key={t}><button type="button" aria-pressed={time === t} onClick={() => setTime(t)} className={`w-full min-h-11 border text-sm ${time === t ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>{to12h(t)}</button></li>)}</ul>}
          </>)}
          <div><label className="eyebrow" htmlFor="ss-n">Note (optional)</label><textarea id="ss-n" rows={2} maxLength={300} className={field} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          {res && !res.ok && <p role="alert" className="text-sm text-red-800">{res.error}</p>}
          <button type="button" className="btn btn-solid" disabled={pending || (mode === "move" && !time)} onClick={send}>{pending ? "Sending…" : mode === "move" ? "Send request" : "Request cancellation"}</button>
        </div>
      )}
    </section>
  );
}
