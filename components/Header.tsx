import Link from "next/link";
import { MobileNav } from "./MobileNav";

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

/** Dark luxury navigation: wordmark left, links centre, one strong booking button right. */
export function Header() {
  return (
    <header className="on-dark sticky top-0 z-40 bg-nav text-ivory border-b border-white/10">
      <div className="wrap flex h-[4.25rem] md:h-24 items-center justify-between gap-3 sm:gap-6">
        <Link href="/" className="group flex items-center gap-3 shrink-0">
          <span aria-hidden className="grid size-10 md:size-12 place-items-center rounded-full border border-accent/70 font-[family-name:var(--font-display)] text-xl md:text-2xl text-accent transition-colors group-hover:bg-accent group-hover:text-ink">B</span>
          <span className="leading-none">
            <span className="block font-[family-name:var(--font-display)] text-[1.35rem] md:text-[1.7rem] tracking-wide text-ivory">Bellissimo</span>
            <span className="mt-1 hidden sm:block text-[0.62rem] md:text-[0.68rem] tracking-[0.34em] uppercase text-ivory/70">Hair Salon · Islamabad</span>
          </span>
        </Link>
        <nav aria-label="Primary" className="hidden xl:flex items-center gap-8 text-[0.82rem] tracking-wide">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="nav-link text-ivory/85 hover:text-accent-hover transition-colors">{n.label}</Link>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <Link href="/book" className="btn btn-solid hidden sm:inline-flex !min-h-11 !px-6">Book now</Link>
          <MobileNav items={NAV} />
        </div>
      </div>
    </header>
  );
}
