import type { Metadata } from "next";
import Link from "next/link";
import { SalonImage } from "@/components/SalonImage";
import { SectionHeading } from "@/components/SectionHeading";
import { images } from "@/lib/images";

export const metadata: Metadata = { title: "About" };

export default function About() {
  return (
    <>
      <section className="wrap pt-20 md:pt-28 grid gap-12 md:grid-cols-2 md:gap-20 items-center">
        <div>
          <p className="eyebrow">About Bellissimo</p>
          <h1 className="mt-4 text-4xl md:text-6xl leading-[1.08]">Where beauty meets excellence</h1>
          <p className="mt-6 text-stone leading-relaxed">
            Bellissimo is a hair and grooming salon in Islamabad, built around a simple idea: looking your best shouldn&rsquo;t break the bank, and it should never come at the cost of care.
          </p>
        </div>
        <SalonImage src={images.section[0]} alt="Bellissimo Hair Salon" ratio="4 / 5" />
      </section>

      <section className="wrap mt-24 grid gap-10 md:grid-cols-3">
        {[
          ["Our philosophy", "Every visit should leave you feeling rejuvenated and confident. We aim to meet your expectations, and then exceed them."],
          ["Our standards", "Professional, friendly stylists and barbers; a clean, hygienic environment; and services priced with honest value in mind."],
          ["Our promise", "A comfortable, welcoming experience from the moment you walk in, whether it is a quick trim or a full treatment."],
        ].map(([t, d]) => (
          <div key={t} className="border-t border-ink pt-5">
            <h2 className="text-2xl">{t}</h2>
            <p className="mt-3 text-stone leading-relaxed">{d}</p>
          </div>
        ))}
      </section>

      <section className="wrap mt-24 text-center">
        <SectionHeading align="center" title="Come in and see for yourself">Browse the full price list, then book your visit online.</SectionHeading>
        <div className="mt-8 flex justify-center gap-4 flex-wrap">
          <Link href="/book" className="btn btn-solid">Book an Appointment</Link>
          <Link href="/services/men" className="btn btn-line">Services &amp; Prices</Link>
        </div>
      </section>
    </>
  );
}
