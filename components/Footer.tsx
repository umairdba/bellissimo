import Link from "next/link";
import { NAV } from "./Header";
import { Hours } from "./Hours";
import type { SalonInfo } from "@/lib/settings";
import { prettyPhone } from "@/lib/format";

export function Footer({ salon }: { salon: SalonInfo }) {
  return (
    <footer className="bg-ink text-ivory/80 mt-24">
      <div className="wrap py-16 grid gap-12 md:grid-cols-4">
        <div className="md:col-span-1">
          <p className="font-[family-name:var(--font-display)] text-2xl text-ivory">Bellissimo</p>
          <p className="eyebrow !text-champagne mt-2">{salon.tagline}</p>
        </div>
        <div>
          <h2 className="eyebrow !text-champagne mb-4">Visit</h2>
          <address className="not-italic text-sm leading-relaxed">{salon.address}</address>
        </div>
        <div>
          <h2 className="eyebrow !text-champagne mb-4">Contact</h2>
          <ul className="text-sm space-y-2">
            <li><a className="inline-block py-1.5 hover:text-champagne" href={`tel:${salon.phone}`}>{prettyPhone(salon.phone)}</a></li>
            <li><a className="inline-block py-1.5 hover:text-champagne" href={`mailto:${salon.email}`}>{salon.email}</a></li>
            {salon.social.instagram && <li><a className="inline-block py-1.5 hover:text-champagne" href={salon.social.instagram} rel="noopener noreferrer" target="_blank">Instagram</a></li>}
            {salon.social.facebook && <li><a className="inline-block py-1.5 hover:text-champagne" href={salon.social.facebook} rel="noopener noreferrer" target="_blank">Facebook</a></li>}
          </ul>
        </div>
        <div>
          <h2 className="eyebrow !text-champagne mb-4">Hours</h2>
          <Hours hours={salon.hours} compact />
        </div>
      </div>
      <div className="border-t border-ivory/10">
        <div className="wrap py-6 flex flex-col sm:flex-row justify-between gap-3 text-xs text-ivory/50">
          <p>© {new Date().getFullYear()} {salon.name}. All rights reserved.</p>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-5 gap-y-2">
            {NAV.map((n) => <Link key={n.href} href={n.href} className="inline-block px-1 py-1.5 hover:text-ivory">{n.label}</Link>)}
          </nav>
        </div>
      </div>
    </footer>
  );
}
