import { TZ } from "./time";
import { to12h } from "./format";

type Hours = { days: Record<string, [string, string]> };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** Karachi weekday (0 = Sunday) and minutes since midnight for an instant. */
export function karachiNow(now: Date) {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")), min: Number(g("hour")) * 60 + Number(g("minute")) };
}
const mins = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };

/** Is the salon open right now, and what should the badge say? */
export function openStatus(hours: Hours | null | undefined, now = new Date()): { open: boolean; label: string } | null {
  if (!hours?.days) return null;
  const { day, min } = karachiNow(now);
  const today = hours.days[String(day)];
  if (today && min >= mins(today[0]) && min < mins(today[1])) {
    const left = mins(today[1]) - min;
    return { open: true, label: left <= 60 ? `Open now · closing at ${to12h(today[1])}` : `Open now · until ${to12h(today[1])}` };
  }
  if (today && min < mins(today[0])) return { open: false, label: `Closed · opens today at ${to12h(today[0])}` };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7, h = hours.days[String(d)];
    if (h) return { open: false, label: `Closed · opens ${i === 1 ? "tomorrow" : DAYS[d]} at ${to12h(h[0])}` };
  }
  return { open: false, label: "Closed" };
}

export interface Banner { enabled: boolean; text: string; link: string; from: string; to: string }
export const EMPTY_BANNER: Banner = { enabled: false, text: "", link: "", from: "", to: "" };

/** Show the banner only when switched on, non-empty, and today (Karachi) is inside the optional date range. */
export function bannerVisible(b: Banner | null | undefined, today: string): b is Banner {
  if (!b || !b.enabled || !b.text.trim()) return false;
  if (b.from && today < b.from) return false;
  if (b.to && today > b.to) return false;
  return true;
}
