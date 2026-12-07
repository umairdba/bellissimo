import type { Metadata } from "next";
import { SectionHeading } from "@/components/SectionHeading";
import { BridalForm } from "@/components/BridalForm";
import { BRIDAL_BUDGETS, BRIDAL_SERVICES } from "@/lib/bridal";
import { getSalon } from "@/lib/settings";
import { localDate } from "@/lib/time";

export const metadata: Metadata = { title: "Bridal", description: "Planning your wedding day? Tell us the date and what you need, and our bridal team will message you on WhatsApp." };
export const dynamic = "force-dynamic";

export default async function Bridal() {
  const s = await getSalon();
  return (
    <div className="wrap pt-14 md:pt-20 pb-16">
      <SectionHeading as="h1" eyebrow="Your big day" title="Bridal enquiry">Tell us your wedding date and what you&rsquo;d like help with. Our bridal team will reply on WhatsApp with availability, a trial date and a plan for the day.</SectionHeading>
      <div className="mt-10"><BridalForm services={BRIDAL_SERVICES} budgets={BRIDAL_BUDGETS} minDate={localDate(new Date())} whatsapp={s.whatsapp ?? null} /></div>
    </div>
  );
}
