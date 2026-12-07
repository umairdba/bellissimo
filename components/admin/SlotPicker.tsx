"use client";
import { useEffect, useState } from "react";
import { to12h } from "@/lib/format";

interface Slot { time: string; staffIds: number[] }
interface Resp { slots?: Slot[]; staff?: { id: number; name: string }[]; durationMin?: number; error?: string }

/** Fetches free times for the staff tools and renders them as radio-style buttons. Emits name="time" and name="staffId" with the form. */
export function SlotPicker({ date, services, exclude, staffId, onStaff, initialTime }: {
  date: string; services?: number[]; exclude?: string; staffId: string; onStaff: (v: string) => void; initialTime?: string;
}) {
  const [data, setData] = useState<Resp | null>(null);
  const [time, setTime] = useState(initialTime ?? "");
  const key = `${date}|${(services ?? []).join(",")}|${exclude ?? ""}|${staffId}`;
  useEffect(() => {
    if (!date || (!exclude && !(services && services.length))) { setData(null); return; }
    let live = true; setData(null);
    const qs = new URLSearchParams({ date });
    if (services?.length) qs.set("services", services.join(","));
    if (exclude) qs.set("exclude", exclude);
    if (staffId) qs.set("staff", staffId);
    fetch(`/admin/api/slots?${qs}`).then((r) => r.json()).then((j: Resp) => { if (live) { setData(j); if (j.slots && !j.slots.some((s) => s.time === time)) setTime(""); } })
      .catch(() => live && setData({ error: "Couldn't load times. Please try again." }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <div>
      <div className="max-w-xs">
        <label className="eyebrow block mb-1" htmlFor="sp-staff">Stylist</label>
        <select id="sp-staff" name="staffId" value={staffId} onChange={(e) => onStaff(e.target.value)} className="w-full border-b border-ink/40 bg-transparent py-2 text-sm">
          <option value="">Anyone available</option>
          {(data?.staff ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          {staffId && !(data?.staff ?? []).some((s) => String(s.id) === staffId) && <option value={staffId}>Selected stylist</option>}
        </select>
      </div>
      <input type="hidden" name="time" value={time} />
      <div className="mt-4" aria-live="polite">
        {!data && date && <p className="text-sm text-stone" role="status">Checking availability…</p>}
        {data?.error && <p className="text-sm text-red-800" role="alert">{data.error}</p>}
        {data?.slots && data.slots.length === 0 && <p className="text-sm text-stone">No free times that day{staffId ? " for this stylist" : ""}.</p>}
        {data?.slots && data.slots.length > 0 && (
          <ul className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
            {data.slots.map((s) => (
              <li key={s.time}><button type="button" aria-pressed={time === s.time} onClick={() => setTime(s.time)}
                className={`w-full min-h-10 border text-sm ${time === s.time ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>{to12h(s.time)}</button></li>
            ))}
          </ul>
        )}
      </div>
      {time && <p className="mt-3 text-sm text-stone">Chosen time: <b className="text-ink font-medium">{to12h(time)}</b>{data?.durationMin ? ` · ${data.durationMin} min` : ""}</p>}
    </div>
  );
}
