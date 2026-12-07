export const pkr = (n: number) => `Rs. ${n.toLocaleString("en-PK")}`;

export function duration(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

export function to12h(hhmm: string) {
  const [h, m] = hhmm.split(":").map(Number);
  const suffix = h >= 12 ? "PM" : "AM";
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${suffix}`;
}

/** "+923000000001" -> "+92 300 0000001" */
export function prettyPhone(p: string) {
  return p.replace(/^\+92(\d{3})(\d+)$/, "+92 $1 $2");
}
