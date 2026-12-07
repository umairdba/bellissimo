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

  const stars = (n: number) => "★".repeat(n) + "☆".repeat(5 - n);
  return (
    <>
      <Curtain /><RevealInit />
      {/* Hero: dark, photographic, one clear action */}
      <section className="on-dark relative isolate overflow-hidden bg-ink text-ivory">
        <SalonImage src={images.banner} alt="Bellissimo Hair Salon" priority className="drift absolute inset-0 -z-20 opacity-60" />
        <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(95deg,rgba(15,15,16,.94)_0%,rgba(15,15,16,.72)_48%,rgba(15,15,16,.35)_100%)]" />
        <HairCanvas />
        <div className="wrap hero-in pt-24 pb-16 md:pt-40 md:pb-24">
          <p className="eyebrow">Islamabad · O-9 · Hair, bridal &amp; grooming</p>
          <h1 className="mt-6 text-[2.9rem] sm:text-6xl md:text-[5.2rem] leading-[1.02] max-w-4xl text-ivory">Beauty meets <span className="accent accent-dark">excellence</span>.</h1>
          <p className="mt-7 max-w-xl text-lg text-ivory/80 leading-relaxed">
            A hygienic, welcoming salon with a professional and friendly team, and honest prices for grooming, colour, treatments and care.
          </p>
          <div className="mt-10 flex flex-wrap items-center gap-4">
            <Link href="/book" className="btn btn-solid !min-h-14 !px-9 !text-[0.86rem]">Book an appointment</Link>
            <Link href="/book?now=60" className="btn btn-line text-ivory !min-h-14 hover:!bg-ivory hover:!text-ink">Book right now</Link>
            <Link href="/services/men" className="inline-block py-3 text-sm tracking-[0.14em] uppercase text-ivory/85 underline underline-offset-8 decoration-accent/70 hover:text-accent-hover">Services &amp; prices</Link>
          </div>
          <ul className="mt-14 grid gap-3 sm:grid-cols-3 max-w-4xl">
            {rv.count > 0 && <li className="card-dark px-5 py-4"><p className="font-[family-name:var(--font-display)] text-2xl text-accent" aria-label={`Rated ${rv.average} out of 5`}>{rv.average.toFixed(1)} <span aria-hidden>★</span></p><p className="mt-1 text-sm text-ivory/75">from {rv.count} customer review{rv.count === 1 ? "" : "s"}</p></li>}
            {offers.defaultPercent > 0 && <li className="card-dark px-5 py-4"><p className="font-[family-name:var(--font-display)] text-2xl text-accent">{offers.defaultPercent}% off</p><p className="mt-1 text-sm text-ivory/75">when you book online</p></li>}
            <li className="card-dark px-5 py-4"><p className="font-[family-name:var(--font-display)] text-2xl text-accent">Hygienic</p><p className="mt-1 text-sm text-ivory/75">by habit, every single visit</p></li>
          </ul>
        </div>
      </section>

      <div className="wrap pt-8 empty:hidden"><SlowHourNotice /></div>

      <SnipDivider />

      {/* Intro */}
      <section data-reveal className="wrap mt-20 md:mt-28 grid gap-10 md:grid-cols-[1fr_1.4fr] md:gap-20 items-start">
        <div><SectionHeading eyebrow="Welcome" title="An unparalleled salon experience" /><div className="rule-copper mt-6" /></div>
        <div className="text-stone leading-relaxed space-y-4 text-[1.05rem]">
          <p>At Bellissimo we combine professionalism, friendliness and a real commitment to your well-being. Every visit is meant to leave you feeling rejuvenated and confident.</p>
          <p>Step into our hygienic environment and enjoy a full range of services at exceptional value, because we aim not just to meet your expectations but to exceed them.</p>
          <Link href="/about" className="inline-block text-sm tracking-[0.14em] uppercase text-bronze underline underline-offset-8 decoration-bronze/40 hover:decoration-bronze">Our story</Link>
        </div>
      </section>

      {/* Men / Women */}
      <section data-reveal-stagger className="wrap mt-16 md:mt-24 grid gap-6 md:grid-cols-2">
        {[
          ["/services/men", "For him", "Men\u2019s Services", "Haircuts and fades, shaves, beard grooming, colour, facials, massage and treatments, with prices listed in full."],
          ["/services/women", "For her", "Women\u2019s Services", "Hair, colour, treatments, skincare and beauty. The full menu and prices are being finalised."],
        ].map(([href, eb, t, d]) => (
          <Link key={href} href={href} className="card card-hover group p-8 md:p-12 block">
            <p className="eyebrow">{eb}</p>
            <h2 className="mt-3 text-3xl md:text-4xl">{t}</h2>
            <p className="mt-4 text-stone max-w-sm leading-relaxed">{d}</p>
            <span className="mt-10 inline-flex items-center gap-3 text-xs tracking-[0.16em] uppercase text-bronze"><span aria-hidden className="grid size-10 place-items-center rounded-full bg-ink text-accent transition-transform group-hover:translate-x-1">&rarr;</span>Explore</span>
          </Link>
        ))}
      </section>

      {/* Popular */}
      {popular.length > 0 && (
        <section data-reveal className="mt-20 md:mt-28 bg-cream py-16 md:py-20">
          <div className="wrap">
            <SectionHeading eyebrow="Popular treatments" title="Most requested" />
            <ul data-reveal-stagger className="mt-10 grid gap-4 md:grid-cols-2">
              {popular.map((p) => (
                <li key={p.slug}>
                  <Link href={`/book?service=${p.slug}`} className="card card-hover flex items-center justify-between gap-4 px-6 py-5">
                    <span>
                      <span className="block font-[family-name:var(--font-display)] text-xl text-ink">{p.name}</span>
                      <span className="block text-xs text-stone mt-1">Approx. {duration(p.duration_min)} · tap to book</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-ink px-4 py-2 font-[family-name:var(--font-display)] text-lg text-accent">{pkr(p.price_pkr)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      {/* Why */}
      <section className="wrap mt-20 md:mt-28">
        <div className="grid gap-12 md:grid-cols-[1fr_2fr]">
          <div><SectionHeading eyebrow="Why Bellissimo" title="The details that matter" /><div className="rule-copper mt-6" /></div>
          <dl data-reveal-stagger className="grid gap-x-10 gap-y-10 sm:grid-cols-2">
            {WHY.map(([t, d], i) => (
              <div key={t} className="border-t border-champagne pt-5">
                <p aria-hidden className="font-[family-name:var(--font-display)] text-sm tracking-[0.2em] text-bronze">0{i + 1}</p>
                <dt className="mt-2 font-[family-name:var(--font-display)] text-xl text-ink">{t}</dt>
                <dd className="mt-2 text-sm text-stone leading-relaxed">{d}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* Gallery strip */}
      <section className="wrap mt-20 md:mt-28">
        <div className="flex items-end justify-between gap-6">
          <SectionHeading eyebrow="Gallery" title="Inside the salon" />
          <Link href="/gallery" className="text-xs tracking-[0.16em] uppercase text-bronze underline underline-offset-8 decoration-bronze/40 shrink-0">View all</Link>
        </div>
        <ul data-reveal-photos className="mt-10 grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4">
          {images.gallery.slice(0, 4).map((src, i) => (
            <li key={src} className="overflow-hidden rounded-xl"><SalonImage src={src} alt={`Bellissimo salon photograph ${i + 1}`} ratio="4 / 5" /></li>
          ))}
        </ul>
      </section>

      {/* Reviews: social proof on soft cream */}
      {rv.count > 0 && (
        <section className="mt-20 md:mt-28 bg-cream py-16 md:py-20">
          <div className="wrap">
            <div className="flex flex-wrap items-end justify-between gap-6">
              <SectionHeading eyebrow="Kind words" title="What customers say" />
              <p className="text-sm text-stone"><span className="font-[family-name:var(--font-display)] text-3xl text-ink">{rv.average.toFixed(1)}</span> <span aria-hidden className="text-copper">★</span> average from {rv.count} reviews · <Link href="/reviews" className="underline underline-offset-4 text-bronze">read all</Link></p>
            </div>
            <ul data-reveal-stagger className="mt-10 grid gap-6 md:grid-cols-3">{rv.reviews.map((r) => (
              <li key={r.id} className="card p-7">
                <span aria-hidden className="block font-[family-name:var(--font-display)] text-6xl leading-none text-copper/70">&ldquo;</span>
                {r.comment && <p className="-mt-2 leading-relaxed text-charcoal">{r.comment}</p>}
                <p role="img" aria-label={`${r.rating} out of 5`} className="mt-5 text-copper tracking-widest"><span aria-hidden>{stars(r.rating)}</span></p>
                <p className="mt-1 text-sm text-stone">{r.name}</p>
              </li>
            ))}</ul>
          </div>
        </section>
      )}

      {/* Conversion band */}
      <section data-reveal className="on-dark mt-20 md:mt-28 bg-ink text-ivory">
        <div className="wrap py-16 md:py-24 grid gap-8 md:grid-cols-[1.4fr_1fr] items-center">
          <div>
            <p className="eyebrow">Ready when you are</p>
            <h2 className="mt-4 text-4xl md:text-5xl leading-tight text-ivory">Your best look is <span className="accent accent-dark">one tap</span> away.</h2>
            <p className="mt-5 text-ivory/75 max-w-lg">Choose a service, pick a time and reserve it online. Your advance goes towards the bill, and the rest is paid at the salon.</p>
          </div>
          <div className="flex flex-wrap md:justify-end gap-4">
            <Link href="/book" className="btn btn-solid !min-h-14 !px-9">Book an appointment</Link>
            <a href={`tel:${salon.phone}`} className="btn btn-line text-ivory !min-h-14 hover:!bg-ivory hover:!text-ink">Call {prettyPhone(salon.phone)}</a>
          </div>
        </div>
      </section>

      {/* Visit */}
      <section data-reveal className="wrap mt-20 md:mt-28 grid gap-10 md:grid-cols-2 items-start">
        <div>
          <SectionHeading eyebrow="Visit us" title="Open every day" />
          <div className="mt-8 max-w-sm"><Hours hours={salon.hours} /></div>
          <address className="not-italic mt-8 text-stone leading-relaxed">{salon.address}</address>
          <p className="mt-4"><a href={`tel:${salon.phone}`} className="underline underline-offset-4 decoration-bronze/50">{prettyPhone(salon.phone)}</a></p>
          <Link href="/book" className="btn btn-solid mt-8">Book an appointment</Link>
        </div>
        <div className="card overflow-hidden p-0"><MapEmbed address={salon.address} /></div>
      </section>
    </>
  );
}
