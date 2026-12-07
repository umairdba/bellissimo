import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { pool } from "@/lib/db";
import { styleFinderEnabled } from "@/lib/admin/features";
import { STYLES } from "@/lib/styles";
import { SectionHeading } from "@/components/SectionHeading";
import { StyleFinder } from "@/components/StyleFinder";

export const metadata: Metadata = {
  title: "Find your style",
  description: "Take or upload a photo and see which haircuts and beard styles suit your face shape. Your photos stay on your device.",
};
export const dynamic = "force-dynamic";

export default async function FindYourStyle() {
  if (!(await styleFinderEnabled())) notFound();
  const slugs = [...new Set(STYLES.map((s) => s.service))];
  const { rows } = await pool.query<{ slug: string; name: string; price_pkr: number }>(
    "SELECT slug, name, price_pkr FROM services WHERE slug = ANY($1) AND is_active AND online_bookable AND price_pkr IS NOT NULL", [slugs]);
  const services = Object.fromEntries(rows.map((r) => [r.slug, { name: r.name, price: r.price_pkr }]));
  return (
    <div className="wrap pt-14 md:pt-20 pb-10">
      <SectionHeading as="h1" eyebrow="Choose your look" title="Find your style">Add a photo of your face, from the front and from the sides if you like, and we&rsquo;ll suggest the haircuts and beard styles that suit your face shape.</SectionHeading>
      <div className="mt-10"><StyleFinder services={services} /></div>
    </div>
  );
}
