import Link from "next/link";
import { SalonImage } from "@/components/SalonImage";
import { SectionHeading } from "@/components/SectionHeading";
import { Hours } from "@/components/Hours";
import { MapEmbed } from "@/components/MapEmbed";
import { getSalon } from "@/lib/settings";
import { getPopular } from "@/lib/catalog";
import { approvedReviews } from "@/lib/customer";
import { SlowHourNotice } from "@/components/SlowHourNotice";
import { getOfferConfig } from "@/lib/offers";
import { pool } from "@/lib/db";
import { images } from "@/lib/images";
import { Curtain } from "@/components/Curtain";
import { HairCanvas } from "@/components/HairCanvas";
import { RevealInit } from "@/components/RevealInit";
import { SnipDivider } from "@/components/SnipDivider";
import { duration, pkr, prettyPhone } from "@/lib/format";

export const dynamic = "force-dynamic";

const WHY = [
  ["Professional, friendly team", "Skilled stylists and barbers who take the time to understand what you want."],
  ["Hygienic by habit", "A clean, carefully kept salon is the baseline for every service, not an extra."],
  ["Honest value", "Clear, affordable prices published up front, so there are no surprises at the till."],
  ["A welcoming room", "Comfortable and unhurried, whether you are in for a quick trim or a long treatment."],
];

export default async function Home() {
  const [salon, offers, rv, popular] = await Promise.all([
    getSalon(), getOfferConfig(pool), approvedReviews(3),
    getPopular(["haircut", "fade-haircut", "shave-steam", "keratin"]),
  ]);

  return (
    <>
      <Curtain /><RevealInit />
      {/* Hero */}
      <section className="relative isolate overflow-hidden bg-ink text-ivory">
        <SalonImage src={images.banner} alt="Bellissimo Hair Salon" priority className="drift absolute inset-0 -z-10 opacity-55" />
        <HairCanvas />
        <div className="wrap hero-in py-28 md:py-44">
          <p className="eyebrow !text-champagne">Islamabad · O-9</p>
          <h1 className="mt-5 text-5xl md:text-7xl leading-[1.04] max-w-3xl">Beauty meets <span className="accent accent-dark">excellence</span>.</h1>
          <p className="mt-6 max-w-xl text-ivory/80 leading-relaxed">
            A hygienic, welcoming salon with a professional and friendly team, and honest prices for grooming, colour, treatments and care.
          </p>
          <div className="mt-10 flex flex-wrap gap-4">
            <Link href="/book" className="btn bg-ivory text-ink hover:bg-champagne">Book an Appointment</Link>
            <Link href="/book?now=60" className="btn btn-line text-ivory hover:!bg-ivory hover:!text-ink">Book right now</Link>
            <Link href="/services/men" className="btn btn-line text-ivory hover:!bg-ivory hover:!text-ink">View Services &amp; Prices</Link>
          </div>
        </div>
      </section>

      <div className="wrap pt-6 empty:hidden"><SlowHourNotice /></div>
      {offers.defaultPercent > 0 && (
        <p className="bg-cream border-b border-champagne text-center text-sm py-3 px-4">Book online and save <strong>{offers.defaultPercent}%</strong> on your visit. <Link href="/book" className="underline underline-offset-4">Book now</Link></p>
      )}

      <SnipDivider />

      {/* Intro */}
      <section data-reveal className="wrap mt-16 grid gap-10 md:grid-cols-[1fr_1.4fr] md:gap-20 items-start">
        <SectionHeading eyebrow="Welcome" title="An unparalleled salon experience" />
        <div className="text-stone leading-relaxed space-y-4">
          <p>At Bellissimo we combine professionalism, friendliness and a real commitment to your well-being. Every visit is meant to leave you feeling rejuvenated and confident.</p>
          <p>Step into our hygienic environment and enjoy a full range of services at exceptional value, because we aim not just to meet your expectations but to exceed them.</p>
          <Link href="/about" className="inline-block text-sm tracking-[0.14em] uppercase text-bronze-dark underline underline-offset-8 decoration-bronze/50">Our story</Link>
        </div>
      </section>

      {/* Men / Women */}
      <section data-reveal-stagger className="wrap mt-24 grid gap-px bg-champagne md:grid-cols-2 border border-champagne">
        <Link href="/services/men" className="group bg-ivory p-8 md:p-12 hover:bg-cream transition-colors">
          <p className="eyebrow">For him</p>
          <h2 className="mt-3 text-3xl md:text-4xl">Men&rsquo;s Services</h2>
          <p className="mt-4 text-stone max-w-sm">Haircuts and fades, shaves, beard grooming, colour, facials, massage and treatments, with prices listed in full.</p>
          <span className="mt-8 inline-block text-xs tracking-[0.16em] uppercase text-bronze-dark group-hover:translate-x-1 transition-transform">Explore &rarr;</span>
        </Link>
        <Link href="/services/women" className="group bg-ivory p-8 md:p-12 hover:bg-cream transition-colors">
          <p className="eyebrow">For her</p>
          <h2 className="mt-3 text-3xl md:text-4xl">Women&rsquo;s Services</h2>
          <p className="mt-4 text-stone max-w-sm">Hair, colour, treatments, skincare and beauty. The full menu and prices are being finalised.</p>
          <span className="mt-8 inline-block text-xs tracking-[0.16em] uppercase text-bronze-dark group-hover:translate-x-1 transition-transform">Explore &rarr;</span>
        </Link>
      </section>

      {/* Popular */}
      {popular.length > 0 && (
        <section data-reveal className="wrap mt-24">
          <SectionHeading eyebrow="Popular treatments" title="Most requested" />
          <ul data-reveal-stagger className="mt-10 grid gap-x-12 md:grid-cols-2">
            {popular.map((p) => (
              <li key={p.slug} className="flex items-baseline justify-between gap-4 py-5 border-b border-champagne">
                <div>
                  <p className="font-[family-name:var(--font-display)] text-xl">{p.name}</p>
                  <p className="text-xs text-stone mt-1">Approx. {duration(p.duration_min)}</p>
                </div>
                <p className="font-[family-name:var(--font-display)] text-xl">{pkr(p.price_pkr)}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Why */}
      <section className="mt-24 bg-cream py-20">
        <div className="wrap grid gap-12 md:grid-cols-[1fr_2fr]">
          <SectionHeading eyebrow="Why Bellissimo" title="The details that matter" />
          <dl data-reveal-stagger className="grid gap-x-10 gap-y-8 sm:grid-cols-2">
            {WHY.map(([t, d]) => (
              <div key={t}>
                <dt className="font-[family-name:var(--font-display)] text-xl">{t}</dt>
                <dd className="mt-2 text-sm text-stone leading-relaxed">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Gallery strip */}
      <section className="wrap mt-24">
        <div className="flex items-end justify-between gap-6">
          <SectionHeading eyebrow="Gallery" title="Inside the salon" />
          <Link href="/gallery" className="text-xs tracking-[0.16em] uppercase text-bronze-dark underline underline-offset-8 decoration-bronze/50 shrink-0">View all</Link>
        </div>
        <ul data-reveal-photos className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-3">
          {images.gallery.slice(0, 4).map((src, i) => (
            <li key={src}><SalonImage src={src} alt={`Bellissimo salon photograph ${i + 1}`} ratio="4 / 5" /></li>
          ))}
        </ul>
      </section>

      {rv.count > 0 && (
        <section className="wrap mt-24">
          <div className="flex items-end justify-between gap-6"><SectionHeading eyebrow="Kind words" title="What customers say" /><Link href="/reviews" className="text-xs tracking-[0.16em] uppercase text-bronze-dark underline underline-offset-8 decoration-bronze/50 shrink-0">All reviews</Link></div>
          <ul data-reveal-stagger className="mt-10 grid gap-8 md:grid-cols-3">{rv.reviews.map((r) => (
            <li key={r.id} className="border-t border-ink pt-5"><p role="img" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}<span className="text-champagne">{"★".repeat(5 - r.rating)}</span></p>{r.comment && <p className="mt-3 leading-relaxed">{r.comment}</p>}<p className="mt-3 text-sm text-stone">{r.name}</p></li>
          ))}</ul>
        </section>
      )}

      {/* Visit */}
      <section data-reveal className="wrap mt-24 grid gap-10 md:grid-cols-2">
        <div>
          <SectionHeading eyebrow="Visit us" title="Open every day" />
          <div className="mt-8 max-w-sm"><Hours hours={salon.hours} /></div>
          <address className="not-italic mt-8 text-stone leading-relaxed">{salon.address}</address>
          <p className="mt-4"><a href={`tel:${salon.phone}`} className="underline underline-offset-4 decoration-bronze/50">{prettyPhone(salon.phone)}</a></p>
          <Link href="/book" className="btn btn-solid mt-8">Book an Appointment</Link>
        </div>
        <div className="border border-champagne"><MapEmbed address={salon.address} /></div>
      </section>
    </>
  );
}
