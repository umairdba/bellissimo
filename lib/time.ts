/** Pakistan Standard Time is a fixed UTC+5 (no DST). All salon-local logic goes through here. */
export const TZ = "Asia/Karachi";
const OFFSET = "+05:00";

/** Local date string (YYYY-MM-DD) for an instant. */
export const localDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);

/** Instant for a local date + "HH:MM". */
export const atLocal = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00${OFFSET}`);

/** 0 = Sunday … 6 = Saturday for a local date. */
export const weekdayOf = (date: string) => new Date(`${date}T12:00:00${OFFSET}`).getUTCDay();

export const addDays = (date: string, n: number) => localDate(new Date(atLocal(date, "12:00").getTime() + n * 86_400_000));

export const minutesOf = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return h * 60 + m; };
export const hhmmOf = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

export const fmtDate = (d: Date) =>
  new Intl.DateTimeFormat("en-GB", { timeZone: TZ, weekday: "short", day: "numeric", month: "long", year: "numeric" }).format(d);
export const fmtTime = (d: Date) =>
  new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", minute: "2-digit", hour12: true }).format(d);
