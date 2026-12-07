import type { Metadata } from "next";
import Link from "next/link";
import { pool } from "@/lib/db";
import { SectionHeading } from "@/components/SectionHeading";
import { SampleBadge } from "@/components/Badge";

export const metadata: Metadata = { title: "Our stylists", description: "Meet the Bellissimo Hair Salon team in Islamabad." };
export const dynamic = "force-dynamic";

export default async function Stylists() {
  const { rows } = await pool.query<{ slug: string; display_name: string; title: string | null; specialties: string | null; photo_url: string | null; is_demo: boolean; years_experience: number | null }>(
    "SELECT slug::text AS slug, display_name, title, specialties, photo_url, is_demo, years_experience FROM staff WHERE is_active ORDER BY display_name");
  return (
    <div className="wrap pt-14 md:pt-20">
      <SectionHeading as="h1" eyebrow="The team" title="Our stylists">Choose who you would like to see, or let us match you with whoever is free.</SectionHeading>
      <ul className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((s) => (
          <li key={s.slug}>
            <Link href={`/stylists/${s.slug}`} className="card card-hover group block overflow-hidden">
              <div className="aspect-[4/5] bg-cream overflow-hidden">
                {s.photo_url
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={s.photo_url} alt={s.display_name} className="size-full object-cover" loading="lazy" />
                  : <div className="size-full grid place-items-center font-[family-name:var(--font-display)] text-6xl text-bronze-dark" aria-hidden="true">{s.display_name.split(" ").map((x) => x[0]).slice(0, 2).join("")}</div>}
              </div>
              <h2 className="mt-5 px-5 text-2xl group-hover:text-bronze-dark">{s.display_name} {s.is_demo && <SampleBadge>Demo</SampleBadge>}</h2>
              <p className="px-5 text-sm text-stone">{[s.title, s.years_experience !== null ? `${s.years_experience} years` : null].filter(Boolean).join(" · ")}</p>
              {s.specialties && <p className="mt-1 px-5 text-sm">{s.specialties}</p>}<span className="block h-5" />
            </Link>
          </li>
        ))}
        {rows.length === 0 && <li className="text-stone">Our team page is being updated.</li>}
      </ul>
    </div>
  );
}
