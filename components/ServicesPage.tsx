import Link from "next/link";
import { ServiceCatalog } from "./ServiceCatalog";
import type { ServiceCategory } from "@/lib/types";

export function ServicesPage({ audience, intro, categories, notice }: {
  audience: "men" | "women"; intro: string; categories: ServiceCategory[]; notice?: React.ReactNode;
}) {
  return (
    <div className="wrap pt-16 md:pt-24">
      <p className="eyebrow">Services &amp; prices</p>
      <h1 className="mt-4 text-4xl md:text-6xl">{audience === "men" ? "Men’s Services" : "Women’s Services"}</h1>
      <p className="mt-5 max-w-2xl text-stone leading-relaxed">{intro}</p>
      <nav className="mt-8 flex gap-6 text-sm border-b border-champagne" aria-label="Choose menu">
        <Link href="/services/men" aria-current={audience === "men" ? "page" : undefined} className={`pb-3 ${audience === "men" ? "border-b-2 border-ink text-ink" : "text-stone"}`}>Men</Link>
        <Link href="/services/women" aria-current={audience === "women" ? "page" : undefined} className={`pb-3 ${audience === "women" ? "border-b-2 border-ink text-ink" : "text-stone"}`}>Women</Link>
      </nav>
      {notice && <div className="mt-8 border border-bronze/50 bg-cream p-5 text-sm text-charcoal leading-relaxed">{notice}</div>}
      <div className="mt-12"><ServiceCatalog categories={categories} /></div>
      <p className="mt-12 text-xs text-stone max-w-xl">Durations are approximate. An advance payment is required to confirm an online booking; the remaining balance is paid at the salon after your service.</p>
    </div>
  );
}
