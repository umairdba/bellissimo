import Link from "next/link";
import type { ServiceCategory } from "@/lib/types";
import { duration, pkr } from "@/lib/format";
import { SampleBadge } from "./Badge";

/** Editorial price-list layout: category sidebar + ruled rows. Unconfirmed prices are never shown as numbers. */
export function ServiceCatalog({ categories }: { categories: ServiceCategory[] }) {
  return (
    <div className="grid gap-10 lg:grid-cols-[14rem_1fr]">
      <nav aria-label="Service categories" className="lg:sticky lg:top-28 self-start">
        <ul className="flex lg:flex-col gap-x-6 gap-y-2 flex-wrap text-sm">
          {categories.map((c) => (
            <li key={c.id}><a href={`#${c.slug}`} className="text-stone hover:text-bronze">{c.name}</a></li>
          ))}
        </ul>
      </nav>
      <div className="space-y-14">
        {categories.map((c) => (
          <section key={c.id} id={c.slug} className="scroll-mt-28">
            <h2 className="text-2xl md:text-3xl pb-3 border-b border-ink">{c.name}</h2>
            <ul>
              {c.services.map((s) => (
                <li key={s.id} className="flex items-baseline gap-4 py-4 border-b border-champagne">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {s.name} {s.isPlaceholder && <SampleBadge />}
                    </p>
                    <p className="text-xs text-stone mt-1">
                      {s.durationIsPlaceholder ? "Approx. " : ""}{duration(s.durationMin)}
                    </p>
                  </div>
                  <div className="text-right whitespace-nowrap">
                    {s.pricePkr != null && s.priceVerified
                      ? <p className="font-[family-name:var(--font-display)] text-lg">{pkr(s.pricePkr)}</p>
                      : <p className="text-xs text-stone">Price to be confirmed</p>}
                  </div>
                  {s.onlineBookable && (
                    <Link href={`/book?service=${s.slug}`} className="text-xs tracking-[0.14em] uppercase text-bronze-dark hover:underline underline-offset-4 shrink-0">Book</Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
