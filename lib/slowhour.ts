/** Slow-hour discounts: pure rule matching, no database. The server uses it for the real price; the site uses it to show badges. */
export interface SlowRule {
  id: number; label: string; days: number[]; from: string; to: string; percent: number;
  serviceIds: number[] | null; minSpend: number;
}
export interface SlowMatch { ruleId: number; percent: number; label: string; eligibleTotal: number }

const mins = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };

/** `weekday` 0=Sunday..6, `startMin` = minutes since local midnight at which the appointment STARTS. */
export function slowHourMatch(rules: SlowRule[], weekday: number, startMin: number, services: { id: number; price: number }[]): SlowMatch | null {
  const subtotal = services.reduce((n, s) => n + s.price, 0);
  let best: (SlowMatch & { saving: number }) | null = null;
  for (const r of rules) {
    if (!r.days.includes(weekday)) continue;
    if (startMin < mins(r.from) || startMin >= mins(r.to)) continue;
    if (subtotal < r.minSpend) continue;
    const eligible = r.serviceIds ? services.filter((s) => r.serviceIds!.includes(s.id)).reduce((n, s) => n + s.price, 0) : subtotal;
    if (eligible <= 0) continue;
    const saving = Math.floor((eligible * r.percent) / 100);
    if (!best || saving > best.saving) best = { ruleId: r.id, percent: r.percent, label: `${r.label} (${r.percent}% off)`, eligibleTotal: eligible, saving };
  }
  return best ? { ruleId: best.ruleId, percent: best.percent, label: best.label, eligibleTotal: best.eligibleTotal } : null;
}

/** Highest percentage that applies at a given time to ANY of the services, for the badge on the time picker. */
export function slowHourBadge(rules: SlowRule[], weekday: number, startMin: number, services: { id: number; price: number }[]): number {
  return slowHourMatch(rules, weekday, startMin, services)?.percent ?? 0;
}

/** "10% online + 5% extra" wording. Only meaningful when the quiet-hour rate replaces the online rate ("best" stacking) and is higher. */
export function extraNote(percent: number, onlinePercent: number, stacking: "best" | "stack"): string | null {
  if (stacking !== "best" || onlinePercent <= 0 || percent <= onlinePercent) return null;
  return `${onlinePercent}% online booking + ${percent - onlinePercent}% extra`;
}
