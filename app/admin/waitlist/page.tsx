import { requireAdmin } from "@/lib/auth";
import { listWaitlist } from "@/lib/admin/perks";
import { waitStatusAction } from "@/lib/actions/manage";
import { Flash, box } from "@/components/admin/ui";
import { getSalon } from "@/lib/settings";

export const metadata = { title: "Waiting list" };
const wa = (phone: string, name: string, service: string | null, salon: string, date: string) =>
  `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(`Assalam o Alaikum ${name}, this is ${salon}. A time has opened up${service ? ` for ${service}` : ""} on ${date}. Would you like it? Please reply and we'll book it for you.`)}`;

export default async function Waitlist({ searchParams }: { searchParams: Promise<{ show?: string; error?: string; done?: string }> }) {
  await requireAdmin("manager");
  const sp = await searchParams; const show = ["waiting", "notified", "booked", "cancelled", "all"].includes(sp.show ?? "") ? sp.show! : "waiting";
  const [rows, salon] = await Promise.all([listWaitlist(show), getSalon()]);
  return (
    <div className="space-y-8">
      <div><h1 className="text-3xl">Waiting list</h1><p className="mt-2 text-sm text-stone max-w-2xl">Customers who couldn&rsquo;t find a time. When a slot opens (a cancellation, say), tap &ldquo;Message on WhatsApp&rdquo;, then mark them as told. This turns cancelled slots back into income.</p></div>
      <Flash error={sp.error} done={sp.done} />
      <nav aria-label="Filter" className="flex flex-wrap gap-2 text-sm">{["waiting", "notified", "booked", "cancelled", "all"].map((s) => <a key={s} href={`?show=${s}`} aria-current={show === s ? "page" : undefined} className={`border px-3 py-1.5 capitalize ${show === s ? "bg-ink text-ivory border-ink" : "border-champagne"}`}>{s}</a>)}</nav>
      {rows.length === 0 ? <p className={`${box} text-sm text-stone`}>Nobody here.</p> : (
        <ul className="space-y-3">{rows.map((r) => (
          <li key={r.id} className={`${box} flex flex-wrap items-center gap-x-8 gap-y-3`}>
            <div className="min-w-[14rem]"><p className="font-medium">{r.full_name}{r.demo && <span className="ml-2 text-xs text-stone">(demo)</span>}</p><p className="text-sm text-stone">{r.phone}</p></div>
            <div className="text-sm"><p>{r.service ?? "Any service"}</p><p className="text-stone">{r.want_date}{r.from ? ` · ${r.from}${r.to ? `–${r.to}` : "+"}` : ""}</p>{r.note && <p className="text-stone">“{r.note}”</p>}</div>
            <div className="ml-auto flex flex-wrap items-center gap-2 text-sm">
              {r.status === "waiting" && <a className="btn btn-line !min-h-10" href={wa(r.phone, r.full_name, r.service, salon.name, r.want_date)} target="_blank" rel="noopener noreferrer">Message on WhatsApp</a>}
              {(["notified", "booked", "cancelled", "waiting"] as const).filter((s) => s !== r.status).map((s) => (
                <form key={s} action={waitStatusAction}><input type="hidden" name="id" value={r.id} /><input type="hidden" name="status" value={s} /><button className="underline underline-offset-4 py-2" aria-label={`${s === "notified" ? "Told" : s === "waiting" ? "Back to waiting" : s[0].toUpperCase() + s.slice(1)}: ${r.full_name}`}>{s === "notified" ? "Told" : s === "waiting" ? "Back to waiting" : s[0].toUpperCase() + s.slice(1)}</button></form>
              ))}
              <span className="text-xs text-stone capitalize">{r.status}</span>
            </div>
          </li>))}</ul>)}
    </div>
  );
}
