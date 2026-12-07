import type { Metadata } from "next";
import Link from "next/link";
import { pool } from "@/lib/db";
import { approvedReviews } from "@/lib/customer";
import { SectionHeading } from "@/components/SectionHeading";
import { fmtDate } from "@/lib/time";

export const metadata: Metadata = { title: "Reviews", description: "What Bellissimo Hair Salon customers say about their visits." };
export const dynamic = "force-dynamic";

export default async function Reviews() {
  const [{ reviews, count, average }, g] = await Promise.all([approvedReviews(100), pool.query<{ value: string | null }>("SELECT value FROM settings WHERE key = 'google.review_url'")]);
  const google = g.rows[0]?.value ?? null;
  return (
    <div className="wrap pt-14 md:pt-20 max-w-3xl mx-0 md:mx-auto">
      <SectionHeading as="h1" eyebrow="Kind words" title="Customer reviews">{count > 0 ? `${average} out of 5 from ${count} review${count === 1 ? "" : "s"}.` : "Reviews from our customers will appear here."}</SectionHeading>
      <ul className="mt-10 space-y-8">
        {reviews.map((r) => (
          <li key={r.id} className="border-t border-champagne pt-5">
            <p role="img" aria-label={`${r.rating} out of 5`} className="text-lg">{"★".repeat(r.rating)}<span className="text-champagne">{"★".repeat(5 - r.rating)}</span></p>
            {r.comment && <p className="mt-2 leading-relaxed">{r.comment}</p>}
            <p className="mt-2 text-sm text-stone">{r.name}{r.staff ? ` · seen by ${r.staff}` : ""} · {fmtDate(new Date(r.at))}</p>
          </li>
        ))}
      </ul>
      <p className="mt-12 text-sm text-stone">Visited us? After your appointment, your booking page lets you leave a review.{google && <> You can also <a className="underline" href={google} target="_blank" rel="noopener noreferrer">review us on Google</a>.</>} <Link className="underline" href="/book">Book a visit</Link>.</p>
    </div>
  );
}
