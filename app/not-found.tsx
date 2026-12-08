import Link from "next/link";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main id="main" className="flex-1 grid place-items-center px-6 py-24 bg-[#faf8f5] text-[#0f0f10]">
      <div className="max-w-lg text-center">
        <p className="text-sm tracking-[0.2em] uppercase text-[#A04A08]">Bellissimo Hair Salon</p>
        <h1 className="mt-4 text-4xl font-[family-name:var(--font-display)]">We couldn&rsquo;t find that page</h1>
        <p className="mt-4 text-[#5B6270]">The link may be old or mistyped. Here are the most useful places to go next.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link href="/book" className="btn btn-solid">Book an appointment</Link>
          <Link href="/services" className="btn btn-line">See services &amp; prices</Link>
          <Link href="/" className="btn btn-line">Home</Link>
        </div>
      </div>
    </main>
  );
}
