"use client";
import { useState, useTransition } from "react";
import { sendReview, type Res } from "@/lib/actions/customer";

const field = "w-full bg-transparent border-0 border-b border-ink/40 py-2.5 text-base focus:border-bronze focus:outline-none";

export function ReviewForm({ token, defaultName, googleUrl }: { token: string; defaultName: string; googleUrl: string | null }) {
  const [rating, setRating] = useState(0); const [comment, setComment] = useState(""); const [name, setName] = useState(defaultName.split(" ")[0] ?? "");
  const [res, setRes] = useState<Res | null>(null);
  const [pending, start] = useTransition();
  if (res?.ok) return (
    <div role="status" className="border border-bronze/40 bg-cream p-5 text-sm">
      <p>{res.message}</p>
      {googleUrl && <p className="mt-3">Happy with your visit? <a className="underline" href={googleUrl} target="_blank" rel="noopener noreferrer">Share it on Google too</a>.</p>}
    </div>
  );
  return (
    <section aria-labelledby="rv-h" className="mt-10 border-t border-champagne pt-8 max-w-md">
      <h2 id="rv-h" className="text-xl">How was your visit?</h2>
      <fieldset className="mt-4"><legend className="eyebrow">Your rating</legend>
        <div className="mt-2 flex gap-2" role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} out of 5`} onClick={() => setRating(n)} className={`size-11 border text-lg ${rating >= n ? "bg-ink text-ivory border-ink" : "border-champagne"}`}>{n}</button>
          ))}
        </div></fieldset>
      <div className="mt-5"><label className="eyebrow" htmlFor="rv-c">Comment (optional)</label><textarea id="rv-c" rows={3} maxLength={800} className={field} value={comment} onChange={(e) => setComment(e.target.value)} /></div>
      <div className="mt-5"><label className="eyebrow" htmlFor="rv-n">Name to show</label><input id="rv-n" maxLength={60} className={field} value={name} onChange={(e) => setName(e.target.value)} /></div>
      {res && !res.ok && <p role="alert" className="mt-4 text-sm text-red-800">{res.error}</p>}
      <button type="button" className="btn btn-solid mt-6" disabled={pending || rating === 0} onClick={() => start(async () => setRes(await sendReview(token, { rating, comment, name })))}>{pending ? "Sending…" : "Send review"}</button>
    </section>
  );
}
