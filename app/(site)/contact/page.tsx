import type { Metadata } from "next";
import { ContactForm } from "@/components/ContactForm";
import { Hours } from "@/components/Hours";
import { MapEmbed } from "@/components/MapEmbed";
import { getSalon } from "@/lib/settings";
import { prettyPhone } from "@/lib/format";

export const metadata: Metadata = { title: "Contact" };
export const dynamic = "force-dynamic";

export default async function Contact() {
  const s = await getSalon();
  return (
    <div className="wrap pt-16 md:pt-24">
      <p className="eyebrow">Contact</p>
      <h1 className="mt-4 text-4xl md:text-6xl">Get in touch</h1>
      <div className="mt-14 grid gap-14 md:grid-cols-2">
        <div className="space-y-10">
          <div>
            <h2 className="eyebrow mb-3">Address</h2>
            <address className="not-italic leading-relaxed">{s.address}</address>
          </div>
          <div>
            <h2 className="eyebrow mb-3">Phone &amp; email</h2>
            <p><a className="underline underline-offset-4 decoration-bronze/50" href={`tel:${s.phone}`}>{prettyPhone(s.phone)}</a></p>
            <p className="mt-1"><a className="underline underline-offset-4 decoration-bronze/50" href={`mailto:${s.email}`}>{s.email}</a></p>
            {s.whatsapp && <p className="mt-1"><a className="underline underline-offset-4" href={`https://wa.me/${s.whatsapp.replace(/\D/g, "")}`}>WhatsApp</a></p>}
          </div>
          <div>
            <h2 className="eyebrow mb-3">Opening hours</h2>
            <div className="max-w-xs"><Hours hours={s.hours} /></div>
          </div>
        </div>
        <div>
          <h2 className="eyebrow mb-4">Send a message</h2>
          <ContactForm />
        </div>
      </div>
      <div className="mt-16 border border-champagne h-96"><MapEmbed address={s.address} /></div>
    </div>
  );
}
