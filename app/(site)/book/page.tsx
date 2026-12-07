import type { Metadata } from "next";
import { pool } from "@/lib/db";
import { getSalon } from "@/lib/settings";
import { BookingWizard, type WizardCategory } from "@/components/BookingWizard";
import { SlowHourNotice } from "@/components/SlowHourNotice";
import { listPackages, getOfferConfig } from "@/lib/offers";

export const metadata: Metadata = { title: "Book an Appointment" };
export const dynamic = "force-dynamic";

export default async function Book({ searchParams }: { searchParams: Promise<{ service?: string; stylist?: string; now?: string }> }) {
  const sp = await searchParams;
  const [salon, packages, offers, st, { rows }] = await Promise.all([
    getSalon(), listPackages(pool), getOfferConfig(pool),
    sp.stylist && /^[a-z0-9-]{1,80}$/i.test(sp.stylist) ? pool.query<{ id: number; display_name: string }>("SELECT id, display_name FROM staff WHERE slug = $1 AND is_active", [sp.stylist]) : Promise.resolve({ rows: [] as { id: number; display_name: string }[] }),
    pool.query<{ audience: "men" | "women"; cat: string; cat_id: number; id: number; slug: string; name: string; price_pkr: number; duration_min: number }>(
      `SELECT c.audience, c.name AS cat, c.id AS cat_id, s.id, s.slug, s.name, s.price_pkr, s.duration_min
         FROM services s JOIN service_categories c ON c.id = s.category_id
        WHERE s.is_active AND s.online_bookable AND s.price_pkr IS NOT NULL AND c.is_active
        ORDER BY c.audience, c.sort_order, s.sort_order, s.id`),
  ]);
  const cats: WizardCategory[] = [];
  for (const r of rows) {
    let c = cats.find((x) => x.id === r.cat_id);
    if (!c) { c = { id: r.cat_id, audience: r.audience, name: r.cat, services: [] }; cats.push(c); }
    c.services.push({ id: r.id, slug: r.slug, name: r.name, price: r.price_pkr, duration: r.duration_min });
  }
  return (
    <div className="wrap pt-14 md:pt-20">
      <p className="eyebrow">Appointments</p>
      <h1 className="mt-4 text-4xl md:text-5xl">Book online</h1>
      <p className="mt-4 max-w-xl text-stone leading-relaxed">Choose your services and a time. A small advance of Rs. {salon.advancePkr.toLocaleString("en-PK")} confirms your booking; the rest is paid at the salon.{offers.defaultPercent > 0 && <> Book online and save <strong className="text-ink">{offers.defaultPercent}%</strong>.</>}</p>
      <SlowHourNotice className="mt-6 max-w-xl" />
      <div className="mt-10">
        <BookingWizard categories={cats} advance={salon.advancePkr} initialSlug={sp.service} initialQuick={[30, 60, 120].includes(Number(sp.now)) ? Number(sp.now) : 0} initialStaff={st.rows[0] ? { id: st.rows[0].id, name: st.rows[0].display_name } : null}
          packages={packages.map((p) => ({ id: p.id, name: p.name, description: p.description, price: p.price, regular: p.regular, saving: p.saving, services: p.services.map((x) => ({ id: x.id, name: x.name })) }))} />
      </div>
    </div>
  );
}
