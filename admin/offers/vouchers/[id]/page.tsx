import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import { getVoucher } from "@/lib/admin/offers";
import { getSalon } from "@/lib/settings";
import { saveVoucherAction } from "@/lib/actions/manage";
import { Crumb, Flash, box } from "@/components/admin/ui";
import { VoucherFields } from "@/components/admin/VoucherFields";
import { PrintButton } from "@/components/PrintButton";
import { pkr } from "@/lib/format";

export const metadata = { title: "Voucher" };

export default async function VoucherPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const { id: raw } = await params; const sp = await searchParams;
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1 || id > 2_147_483_647) notFound();
  const v = await getVoucher(id);
  if (!v) notFound();
  const salon = await getSalon();
  return (
    <div>
      <Crumb href="/admin/offers#vouchers">Offers &amp; vouchers</Crumb>
      <h1 className="mt-3 text-3xl tracking-wider">{v.code}</h1>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <p className="text-sm text-stone mb-6">{v.uses} use{v.uses === 1 ? "" : "s"}{v.kind === "gift" ? ` · ${pkr(v.used)} used · ${pkr(v.balance ?? 0)} left` : ""}</p>
      <form action={saveVoucherAction} className={`${box} grid gap-x-8 gap-y-5 md:grid-cols-2`}><input type="hidden" name="id" value={v.id} /><VoucherFields v={v} /><div className="md:col-span-2"><button className="btn btn-solid">Save</button></div></form>

      {v.kind === "gift" && (
        <section className="mt-12" aria-labelledby="gc-h">
          <h2 id="gc-h" className="text-2xl print:hidden">Printable gift card</h2>
          <article className="mt-4 max-w-md border-2 border-ink p-8 text-center bg-ivory">
            <p className="font-[family-name:var(--font-display)] text-3xl">{salon.name}</p>
            <p className="eyebrow mt-2">Gift voucher</p>
            <p className="mt-6 font-[family-name:var(--font-display)] text-5xl">{pkr(v.amount_off!)}</p>
            {v.recipient_name && <p className="mt-4 text-sm">For <strong>{v.recipient_name}</strong></p>}
            {v.buyer_name && <p className="text-sm text-stone">From {v.buyer_name}</p>}
            <p className="mt-6 border border-dashed border-ink py-3 text-xl tracking-[0.25em]">{v.code}</p>
            <p className="mt-4 text-xs text-stone">Enter this code when you book online at bellissimo.com.pk.{v.ends_on ? ` Valid until ${v.ends_on}.` : ""}</p>
          </article>
          <div className="mt-4 print:hidden"><PrintButton /></div>
        </section>
      )}
    </div>
  );
}
