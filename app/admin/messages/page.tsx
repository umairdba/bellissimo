import { requireAdmin } from "@/lib/auth";
import { messagesAdmin } from "@/lib/admin/appointments";
import { messageHandledAction } from "@/lib/actions/manage";
import { fmtDate, fmtTime } from "@/lib/time";
import { Flash, box } from "@/components/admin/ui";
import Link from "next/link";
import { whatsappLink } from "@/lib/admin/reminders";

export const metadata = { title: "Messages" };

export default async function Messages({ searchParams }: { searchParams: Promise<{ error?: string; done?: string; kind?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const kind = sp.kind === "bridal" ? "bridal" : sp.kind === "contact" ? "contact" : "all";
  const rows = await messagesAdmin(kind);
  return (
    <div>
      <h1 className="text-3xl">Messages and enquiries</h1>
      <nav aria-label="Filter" className="mt-4 flex gap-2 text-sm">
        {([["all", "All"], ["bridal", "Bridal enquiries"], ["contact", "Contact form"]] as const).map(([k, l]) => <Link key={k} href={k === "all" ? "/admin/messages" : `/admin/messages?kind=${k}`} aria-current={kind === k ? "page" : undefined} className={`px-3 py-1.5 border ${kind === k ? "border-ink bg-ink text-ivory" : "border-champagne"}`}>{l}</Link>)}
      </nav>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <ul className="space-y-4">
        {rows.map((m) => (
          <li key={m.id} className={`${box} ${m.handled_at ? "opacity-70" : ""}`}>
            <div className="flex flex-wrap justify-between gap-2 text-sm"><b className="font-medium">{m.full_name}{m.kind === "bridal" && <span className="ml-2 inline-block border border-bronze px-2 py-0.5 text-xs text-bronze">Bridal</span>}</b><span className="text-stone">{fmtDate(new Date(m.created_at))}, {fmtTime(new Date(m.created_at))}</span></div>
            <p className="mt-1 text-sm">{m.phone && <><a className="underline" href={`tel:${m.phone}`}>{m.phone}</a> · <a className="underline" href={`https://wa.me/${m.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a></>}{m.phone && m.email ? " · " : ""}{m.email && <a className="underline break-all" href={`mailto:${m.email}`}>{m.email}</a>}</p>
            <p className="mt-3 text-sm whitespace-pre-wrap">{m.message}</p>
            {m.kind === "bridal" && m.phone && <p className="mt-3"><a className="btn btn-solid !min-h-10" target="_blank" rel="noopener noreferrer" href={whatsappLink(m.phone, `Assalam o Alaikum ${m.full_name.split(" ")[0]}, thank you for your bridal enquiry at Bellissimo. Congratulations! We would love to be part of your day. Could we discuss your look and a trial date?`)}>Reply on WhatsApp</a></p>}
            <form action={messageHandledAction} className="mt-3"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="handled" value={m.handled_at ? "0" : "1"} /><button className="btn btn-line">{m.handled_at ? "Reopen" : "Mark as handled"}</button></form>
          </li>
        ))}
        {rows.length === 0 && <li className="text-sm text-stone">No messages yet.</li>}
      </ul>
    </div>
  );
}
