import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { pool } from "@/lib/db";
import { approvedReviews } from "@/lib/customer";
import { SampleBadge } from "@/components/Badge";
import { pkr } from "@/lib/format";
import { fmtDate } from "@/lib/time";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  if (!/^[a-z0-9-]{1,80}$/i.test(slug)) return null;
  return (await pool.query<any>("SELECT id, slug::text AS slug, display_name, title, bio, photo_url, specialties, years_experience, is_demo, audience FROM staff WHERE slug = $1 AND is_active", [slug])).rows[0] ?? null;
}
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const s = await load((await params).slug);
  return s ? { title: `${s.display_name}${s.title ? `, ${s.title}` : ""}`, description: s.bio ?? `Book ${s.display_name} at Bellissimo Hair Salon, Islamabad.` } : { title: "Stylist" };
}

export default async function StylistPage({ params }: { params: Promise<{ slug: string }> }) {
  const s = await load((await params).slug);
  if (!s) notFound();
  const [svc, rv] = await Promise.all([
    pool.query<{ name: string; price_pkr: number | null; cat: string }>(`SELECT sv.name, sv.price_pkr, c.name AS cat FROM staff_services ss JOIN services sv ON sv.id = ss.service_id JOIN service_categories c ON c.id = sv.category_id
      WHERE ss.staff_id = $1 AND sv.is_active AND sv.online_bookable AND sv.price_pkr IS NOT NULL ORDER BY c.audience, c.sort_order, sv.sort_order`, [s.id]),
    approvedReviews(10, s.id),
  ]);
  return (
    <div className="wrap pt-14 md:pt-20">
      <Link href="/stylists" className="text-sm text-stone underline underline-offset-4 hover:text-ink">← All stylists</Link>
      <div className="mt-8 grid gap-12 md:grid-cols-[18rem_1fr]">
        <div className="aspect-[4/5] bg-cream border border-champagne overflow-hidden self-start">
          {s.photo_url
            // eslint-disable-next-line @next/next/no-img-element
            ? <img src={s.photo_url} alt={s.display_name} className="size-full object-cover" />
            : <div className="size-full grid place-items-center font-[family-name:var(--font-display)] text-7xl text-bronze/60" aria-hidden="true">{s.display_name.split(" ").map((x: string) => x[0]).slice(0, 2).join("")}</div>}
        </div>
        <div>
          <p className="eyebrow">{s.title ?? "Stylist"}</p>
          <h1 className="mt-3 text-4xl md:text-5xl">{s.display_name} {s.is_demo && <SampleBadge>Demo profile</SampleBadge>}</h1>
          <p className="mt-3 text-sm text-stone">{[s.years_experience !== null ? `${s.years_experience} years of experience` : null, rv.count > 0 ? `${rv.average} ★ from ${rv.count} review${rv.count === 1 ? "" : "s"}` : null].filter(Boolean).join(" · ")}</p>
          {s.bio && <p className="mt-6 max-w-xl leading-relaxed">{s.bio}</p>}
          {s.specialties && <p className="mt-4 text-sm"><span className="text-stone">Specialties: </span>{s.specialties}</p>}
          <p className="mt-8"><Link href={`/book?stylist=${s.slug}`} className="btn btn-solid">Book with {s.display_name.split(" ")[0]}</Link></p>
          {svc.rows.length > 0 && (<section className="mt-12" aria-labelledby="sv-h"><h2 id="sv-h" className="text-2xl">Services</h2>
            <ul className="mt-3 border-y border-champagne divide-y divide-champagne text-sm max-w-xl">{svc.rows.map((x, i) => <li key={i} className="py-2.5 flex justify-between gap-4"><span>{x.name}</span><span>{pkr(x.price_pkr!)}</span></li>)}</ul></section>)}
          {rv.reviews.length > 0 && (<section className="mt-12" aria-labelledby="rv-h"><h2 id="rv-h" className="text-2xl">What customers say</h2>
            <ul className="mt-3 space-y-5 max-w-xl">{rv.reviews.map((r) => <li key={r.id}><p role="img" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}<span className="text-champagne">{"★".repeat(5 - r.rating)}</span></p>{r.comment && <p className="mt-1">{r.comment}</p>}<p className="mt-1 text-xs text-stone">{r.name} · {fmtDate(new Date(r.at))}</p></li>)}</ul></section>)}
        </div>
      </div>
    </div>
  );
}
