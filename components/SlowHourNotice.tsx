import { getFeatures, listSlowRules } from "@/lib/admin/features";
import { to12h } from "@/lib/format";
import { pool } from "@/lib/db";
import { getOfferConfig } from "@/lib/offers";
import { extraNote } from "@/lib/slowhour";

const ORDER = [1, 2, 3, 4, 5, 6, 0]; const NAME = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function days(d: number[]) {
  const s = ORDER.filter((n) => d.includes(n)); if (s.length === 7) return "Every day";
  const out: string[] = []; let i = 0;
  while (i < s.length) { let j = i; while (j + 1 < s.length && ORDER.indexOf(s[j + 1]) === ORDER.indexOf(s[j]) + 1) j++; out.push(j - i >= 2 ? `${NAME[s[i]]}–${NAME[s[j]]}` : s.slice(i, j + 1).map((n) => NAME[n]).join(", ")); i = j + 1; }
  return out.join(", ");
}

/** Customer-facing list of the owner's active quiet-hour offers. Renders nothing when the feature is off or hidden. */
export async function SlowHourNotice({ className = "" }: { className?: string }) {
  const f = await getFeatures(); if (!f.slowHour || !f.slowHourShow) return null;
  const rules = (await listSlowRules()).filter((r) => r.active); if (rules.length === 0) return null;
  const cfg = await getOfferConfig(pool);
  return (
    <aside aria-label="Quiet-hour offers" className={`border border-bronze/40 bg-cream p-4 text-sm ${className}`}>
      <p className="eyebrow">Quiet-hour offers</p>
      <ul className="mt-2 space-y-1">
        {rules.map((r) => <li key={r.id}><strong>{r.percent}% off</strong>{extraNote(r.percent, cfg.defaultPercent, cfg.stacking) && <> ({extraNote(r.percent, cfg.defaultPercent, cfg.stacking)})</>} · {days(r.days)}, appointments starting {to12h(r.from)}–{to12h(r.to)}{r.serviceIds ? " · selected services" : ""}{r.minSpend ? ` · bookings over Rs. ${r.minSpend.toLocaleString("en-PK")}` : ""}</li>)}
      </ul>
      <p className="mt-2 text-xs text-stone">Applied automatically when you choose a time in these hours.</p>
    </aside>
  );
}
