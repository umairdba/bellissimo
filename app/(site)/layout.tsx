import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { getSalon } from "@/lib/settings";
import { getSiteUrl } from "@/lib/seo";
import { images } from "@/lib/images";
import { pool } from "@/lib/db";
import Link from "next/link";
import { getBanner } from "@/lib/admin/features";
import { bannerVisible, openStatus } from "@/lib/openstatus";
import { localDate } from "@/lib/time";
import { MobileBookBar } from "@/components/MobileBookBar";

export const dynamic = "force-dynamic";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const [salon, base, hoursRow, banner] = await Promise.all([getSalon(), getSiteUrl(), pool.query<{ value: any }>("SELECT value FROM settings WHERE key = 'salon.hours'"), getBanner()]);
  const hours = hoursRow.rows[0]?.value;
  const now = new Date(); const status = openStatus(hours, now); const showBanner = bannerVisible(banner, localDate(now));
  const DAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  // Opening hours are only published to search engines once the salon has confirmed them.
  const ld = {
    "@context": "https://schema.org", "@type": "HairSalon", name: salon.name, url: base, image: images.banner, logo: images.logo, telephone: salon.phone, email: salon.email, slogan: salon.tagline,
    address: { "@type": "PostalAddress", streetAddress: salon.address, addressLocality: "Islamabad", addressCountry: "PK" },
    sameAs: Object.values(salon.social).filter(Boolean),
    ...(hours?.verified ? { openingHoursSpecification: Object.entries(hours.days as Record<string, [string, string]>).map(([d, [o, c]]) => ({ "@type": "OpeningHoursSpecification", dayOfWeek: DAY[Number(d)], opens: o, closes: c })) } : {}),
  };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-ink focus:text-ivory focus:px-4 focus:py-2">Skip to content</a>
      {(status || showBanner) && (
        <div className="on-dark bg-ink text-ivory text-[0.8rem] border-b border-white/10" data-topstrip>
          <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-1 py-2">
            {showBanner ? (banner.link ? <Link href={banner.link} className="underline underline-offset-4 decoration-champagne/60 hover:decoration-champagne">{banner.text}</Link> : <p>{banner.text}</p>) : <span />}
            {status && <p data-open-status className="flex items-center gap-2"><span aria-hidden className={`inline-block size-2 rounded-full ${status.open ? "bg-[#7fd1a0]" : "bg-champagne/60"}`} />{status.label}</p>}
          </div>
        </div>
      )}
      <Header />
      <main id="main" className="flex-1">{children}</main>
      <Footer salon={salon} />
      <div aria-hidden className="h-20 sm:hidden bg-ink" />
      <MobileBookBar phone={salon.phone} />
    </>
  );
}
