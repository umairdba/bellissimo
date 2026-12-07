import Link from "next/link";
import { MobileNav } from "./MobileNav";
import { images } from "@/lib/images";

export const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/services/men", label: "Men" },
  { href: "/services/women", label: "Women" },
  { href: "/bridal", label: "Bridal" },
  { href: "/packages", label: "Packages" },
  { href: "/stylists", label: "Stylists" },
  { href: "/gallery", label: "Gallery" },
  { href: "/reviews", label: "Reviews" },
  { href: "/contact", label: "Contact" },
];

export function Header() {
  return (
    <header className="sticky top-0 z-40 bg-ivory/95 backdrop-blur-sm border-b border-champagne">
      <div className="wrap flex h-16 md:h-20 items-center justify-between gap-6">
        <Link href="/" aria-label="Bellissimo Hair Salon – home" className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={images.logo} alt="Bellissimo" className="h-9 md:h-11 w-auto" />
        </Link>
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-5 xl:gap-8 text-[0.82rem] tracking-wide">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="text-charcoal hover:text-bronze transition-colors">{n.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <Link href="/book" className="btn btn-solid hidden sm:inline-flex !min-h-10 !px-5">Book</Link>
          <MobileNav items={NAV} />
        </div>
      </div>
    </header>
  );
}
