import { requireAdmin } from "@/lib/auth";
import { winBack } from "@/lib/admin/business";
import { fmtDate } from "@/lib/time";
import { pkr } from "@/lib/format";

export const metadata = { title: "Win back clients" };

export default async function WinBack({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  await requireAdmin();
  const sp = await searchParams; const days = [30, 45, 60, 90, 120].includes(Number(sp.days)) ? Number(sp.days) : 60;
  const rows = await winBack(days);
  return (
    <div>
      <h1 className="text-3xl">Win back clients</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Regulars (two or more visits) who haven&rsquo;t been in for a while and have nothing booked. One tap opens WhatsApp with a friendly message ready to send. The wording can be changed in the template setting.</p>
      <form method="get" className="mt-6 flex flex-wrap items-end gap-3"><label htmlFor="wb-d" className="eyebrow">Not seen for</label>
        <select id="wb-d" name="days" defaultValue={days} className="border-b border-ink/40 bg-transparent py-2 text-sm">{[30, 45, 60, 90, 120].map((d) => <option key={d} value={d}>{d} days</option>)}</select><button className="btn btn-line">Show</button></form>
      <p className="mt-6 text-sm">{rows.length} client{rows.length === 1 ? "" : "s"}</p>
      {rows.length > 0 && <div className="mt-3 overflow-x-auto"><table className="w-full text-sm min-w-[620px]"><caption className="sr-only">Clients to win back</caption>
        <thead><tr className="text-left eyebrow border-b border-champagne"><th className="py-2 pr-4 font-normal">Client</th><th className="pr-4 font-normal text-right">Visits</th><th className="pr-4 font-normal text-right">Spent</th><th className="pr-4 font-normal">Last visit</th><th className="pr-4 font-normal">Usually</th><th className="relative font-normal"><span className="sr-only">Message</span></th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} className="border-b border-champagne/60"><td className="py-2 pr-4">{r.full_name}</td><td className="pr-4 text-right">{r.visits}</td><td className="pr-4 text-right">{pkr(r.spent)}</td><td className="pr-4 whitespace-nowrap">{fmtDate(new Date(r.last_visit))}</td><td className="pr-4">{(r.favourite ?? "").replace(/ \(demo\)$/i, "")}</td>
          <td><a className="btn btn-line !min-h-9 !py-1" href={r.link} target="_blank" rel="noopener noreferrer" aria-label={`Message ${r.full_name} on WhatsApp`}>WhatsApp</a></td></tr>)}</tbody></table></div>}
      {rows.length === 0 && <p className="mt-4 text-sm text-stone">Nobody matches. Great, or try a shorter time.</p>}
    </div>
  );
}
