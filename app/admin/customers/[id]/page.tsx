import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getCustomer } from "@/lib/admin/customers";
import { fmtDate, fmtTime } from "@/lib/time";
import { pkr, prettyPhone } from "@/lib/format";
import { Crumb, Status } from "@/components/admin/ui";

export const metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const c = await getCustomer((await params).id);
  if (!c) notFound();
  return (
    <div>
      <Crumb href="/admin/customers">Customers</Crumb>
      <h1 className="mt-3 text-3xl">{c.full_name}</h1>
      <p className="mt-2 text-sm"><a className="underline" href={`tel:${c.phone}`}>{prettyPhone(c.phone)}</a> · <a className="underline" href={`https://wa.me/${c.phone.replace(/\D/g, "")}`} target="_blank" rel="noopener noreferrer">WhatsApp</a>{c.email && <> · <a className="underline break-all" href={`mailto:${c.email}`}>{c.email}</a></>}</p>
      <h2 className="mt-10 text-2xl">Bookings</h2>
      <ul className="mt-3 border-y border-champagne divide-y divide-champagne">
        {c.appointments.map((a) => (
          <li key={a.id}><Link href={`/admin/appointments/${a.id}`} className="grid gap-1.5 py-3.5 px-1 hover:bg-cream/60 md:grid-cols-[13rem_1fr_auto] md:items-center">
            <span className="text-sm">{fmtDate(new Date(a.starts_at))}<br />{fmtTime(new Date(a.starts_at))}</span>
            <span className="text-sm">{a.services}<span className="block text-stone">{a.reference} · {pkr(a.total_pkr)}</span></span><Status s={a.status} /></Link></li>
        ))}
        {c.appointments.length === 0 && <li className="py-6 text-sm text-stone">No bookings yet.</li>}
      </ul>
    </div>
  );
}
