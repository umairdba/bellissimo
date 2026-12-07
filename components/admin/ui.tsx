import Link from "next/link";

export const field = "w-full border-b border-ink/40 bg-transparent py-2 text-sm";
export const box = "border border-champagne bg-white/40 p-5";

export function Flash({ error, done }: { error?: string; done?: string }) {
  return (<>
    {error && <p role="alert" className="mb-6 border border-red-800/40 bg-red-50 text-red-900 p-4 text-sm">{error}</p>}
    {done && <p role="status" className="mb-6 border border-bronze/40 bg-cream p-4 text-sm">{done}</p>}
  </>);
}

export function L({ htmlFor, children }: { htmlFor: string; children: React.ReactNode }) {
  return <label className="eyebrow block mb-1" htmlFor={htmlFor}>{children}</label>;
}

export function Check({ name, label, defaultChecked, hint, value }: { name: string; label: string; defaultChecked?: boolean; hint?: string; value?: string | number }) {
  return (
    <label className="flex items-start gap-3 py-1.5 text-sm cursor-pointer">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="mt-0.5 size-5 accent-[#7a5c33]" />
      <span>{label}{hint && <span className="block text-xs text-stone">{hint}</span>}</span>
    </label>
  );
}

const LABEL: Record<string, string> = {
  held: "Waiting for payment", payment_submitted: "Receipt sent · verify", confirmed: "Confirmed", completed: "Completed",
  cancelled: "Cancelled", rejected: "Rejected", expired: "Expired", no_show: "No-show",
};
const TONE: Record<string, string> = {
  payment_submitted: "border-bronze text-bronze-dark", confirmed: "border-ink text-ink", completed: "border-champagne text-stone",
  held: "border-champagne text-stone", cancelled: "border-red-800/50 text-red-900", rejected: "border-red-800/50 text-red-900", expired: "border-champagne text-stone", no_show: "border-red-800/50 text-red-900",
};
export const statusLabel = (s: string) => LABEL[s] ?? s;
export function Status({ s }: { s: string }) {
  return <span className={`inline-block border px-2 py-0.5 text-[0.68rem] tracking-[0.12em] uppercase whitespace-nowrap ${TONE[s] ?? "border-champagne text-stone"}`}>{LABEL[s] ?? s}</span>;
}

export function Crumb({ href, children }: { href: string; children: React.ReactNode }) {
  return <Link href={href} className="text-sm text-stone hover:text-ink underline underline-offset-4">← {children}</Link>;
}
