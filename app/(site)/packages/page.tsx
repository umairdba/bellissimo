import type { Metadata } from "next";
import Link from "next/link";
import { pool } from "@/lib/db";
import { listPackages, getOfferConfig } from "@/lib/offers";
import { SectionHeading } from "@/components/SectionHeading";
import { duration, pkr } from "@/lib/format";
import { getPerkSettings, listPlans } from "@/lib/admin/perks";
import { getSalon } from "@/lib/settings";

export const metadata: Metadata = { title: "Packages", description: "Save with Bellissimo service packages: grooming, facial and more, bundled at one lower price." };
export const dynamic = "force-dynamic";

export default async function Packages() {
  const [packages, offers, perks, allPlans, salon] = await Promise.all([listPackages(pool), getOfferConfig(pool), getPerkSettings(), listPlans(), getSalon()]);
  const plans = perks.membership ? allPlans.filter((p) => p.active) : [];
  return (
    <div className="wrap pt-14 md:pt-20">
      <SectionHeading as="h1" eyebrow="Save more" title="Packages">Book services together and pay one lower price.{offers.defaultPercent > 0 && ` Online bookings also get ${offers.defaultPercent}% off (the better of the two offers applies).`}</SectionHeading>
      {packages.length === 0 ? <p className="mt-10 text-stone">Packages are coming soon. In the meantime you can <Link className="underline" href="/book">book individual services</Link>.</p> : (
        <ul className="mt-12 grid gap-6 md:grid-cols-2">
          {packages.map((p) => (
            <li key={p.id} className="card card-hover p-7 md:p-9 flex flex-col">
              <h2 className="text-2xl">{p.name}</h2>
              {p.description && <p className="mt-2 text-stone text-sm">{p.description}</p>}
              <ul className="mt-4 text-sm space-y-1">{p.services.map((s) => <li key={s.id}>· {s.name}</li>)}</ul>
              <p className="mt-5 text-xs text-stone">About {duration(p.duration)}</p>
              <p className="mt-2"><span className="font-[family-name:var(--font-display)] text-3xl">{pkr(p.price)}</span> <s className="ml-2 text-stone">{pkr(p.regular)}</s> <span className="ml-2 inline-block rounded-full bg-ink px-3 py-1 text-xs tracking-wide text-accent align-middle">save {pkr(p.saving)}</span></p>
              <p className="mt-6"><Link href="/book" className="btn btn-solid">Book this package</Link></p>
            </li>
          ))}
        </ul>
      )}
      {plans.length > 0 && (
        <section aria-labelledby="mem-h" className="mt-20">
          <h2 id="mem-h" className="text-3xl">Memberships</h2>
          <p className="mt-2 text-stone max-w-2xl text-sm">Join once and save on every visit while your plan lasts. The discount is applied automatically when you book with the phone number and email you gave us. Ask at the salon or message us to join.</p>
          <ul className="mt-8 grid gap-6 md:grid-cols-3">{plans.map((p) => (
            <li key={p.id} className="card card-hover p-7">
              <h3 className="text-2xl">{p.name}</h3>
              <p className="mt-2 font-[family-name:var(--font-display)] text-3xl">{p.percent}% off</p>
              <p className="text-sm text-stone">every booking for {p.months} month{p.months > 1 ? "s" : ""}</p>
              {p.description && <p className="mt-3 text-sm text-stone">{p.description}</p>}
              <p className="mt-4 text-lg">{pkr(p.price)}</p>
              {salon.whatsapp && <p className="mt-4"><a className="btn btn-line" href={`https://wa.me/${salon.whatsapp.replace(/\D/g, "")}?text=${encodeURIComponent(`Hello, I'd like to join the ${p.name} membership.`)}`} target="_blank" rel="noopener noreferrer">Join on WhatsApp</a></p>}
            </li>))}</ul>
        </section>
      )}
      <div className="pb-4" />
    </div>
  );
}
