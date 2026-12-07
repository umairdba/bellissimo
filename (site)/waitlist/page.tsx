import type { Metadata } from "next";
import Link from "next/link";
import { pool } from "@/lib/db";
import { SectionHeading } from "@/components/SectionHeading";
import { WaitlistForm } from "@/components/WaitlistForm";
import { getPerkSettings } from "@/lib/admin/perks";
import { localDate } from "@/lib/time";

export const metadata: Metadata = { title: "Waiting list", description: "No time that suits you? Tell us what you need and we'll message you if a slot opens." };
export const dynamic = "force-dynamic";

export default async function WaitlistPage() {
  const [{ waitlist }, { rows }] = await Promise.all([getPerkSettings(), pool.query<{ id: number; name: string }>("SELECT id, name FROM services WHERE is_active AND online_bookable AND price_pkr IS NOT NULL ORDER BY sort_order, name")]);
  return (
    <div className="wrap pt-14 md:pt-20 pb-16">
      <SectionHeading as="h1" eyebrow="Fully booked?" title="Join the waiting list">Tell us the day and service you want. If someone cancels, we&rsquo;ll message you on WhatsApp first.</SectionHeading>
      <div className="mt-10">{waitlist ? <WaitlistForm services={rows} minDate={localDate(new Date())} /> : <p className="border border-champagne bg-cream p-5 max-w-xl">The waiting list isn&rsquo;t open right now. Please <Link href="/book" className="underline underline-offset-4">try booking</Link> or call us.</p>}</div>
    </div>
  );
}
