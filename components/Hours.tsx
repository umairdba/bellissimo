import { to12h } from "@/lib/format";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Collapses identical consecutive days ("Monday – Sunday  10:00 AM – 10:00 PM"). */
export function Hours({ hours, compact = false }: { hours: { days: Record<string, [string, string]> }; compact?: boolean }) {
  const order = [1, 2, 3, 4, 5, 6, 0];
  const groups: { from: number; to: number; open: string; close: string }[] = [];
  for (const d of order) {
    const h = hours.days[String(d)];
    if (!h) continue;
    const last = groups[groups.length - 1];
    if (last && last.open === h[0] && last.close === h[1]) last.to = d;
    else groups.push({ from: d, to: d, open: h[0], close: h[1] });
  }
  return (
    <ul className={compact ? "text-sm space-y-1" : "space-y-2"}>
      {groups.map((g) => (
        <li key={g.from} className="flex flex-wrap justify-between gap-x-6">
          <span>{g.from === g.to ? DAYS[g.from] : `${DAYS[g.from]} – ${DAYS[g.to]}`}</span>
          <span>{to12h(g.open)} – {to12h(g.close)}</span>
        </li>
      ))}
    </ul>
  );
}
