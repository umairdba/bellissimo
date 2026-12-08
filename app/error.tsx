"use client";
import Link from "next/link";

export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" className="flex-1 grid place-items-center px-6 py-24 bg-[#faf8f5] text-[#0f0f10]">
      <div className="max-w-lg text-center">
        <p className="text-sm tracking-[0.2em] uppercase text-[#A04A08]">Bellissimo Hair Salon</p>
        <h1 className="mt-4 text-4xl font-[family-name:var(--font-display)]">Something went wrong on our side</h1>
        <p className="mt-4 text-[#5B6270]">Nothing you did caused this, and no booking was changed. Please try again, or call the salon and we&rsquo;ll look after you.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <button onClick={reset} className="btn btn-solid">Try again</button>
          <Link href="/" className="btn btn-line">Go to the home page</Link>
        </div>
        {error.digest && <p className="mt-8 text-xs text-[#5B6270]">Reference: {error.digest}</p>}
      </div>
    </main>
  );
}
