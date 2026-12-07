"use client";
import { useActionState } from "react";
import { sendContact, type ContactState } from "@/lib/actions/contact";

const field = "w-full bg-transparent border-0 border-b border-ink/40 py-3 text-base focus:border-bronze focus:outline-none";

export function ContactForm() {
  const [state, action, pending] = useActionState<ContactState, FormData>(sendContact, { ok: false });
  if (state.ok) return <p role="status" className="border border-champagne bg-cream p-6">Thank you. Your message has been received and we&rsquo;ll get back to you shortly.</p>;
  return (
    <form action={action} className="space-y-5" noValidate>
      <div><label className="eyebrow" htmlFor="name">Name</label><input id="name" name="name" defaultValue={state.values?.name} required autoComplete="name" className={field} /></div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className="eyebrow" htmlFor="email">Email</label><input id="email" name="email" type="email" defaultValue={state.values?.email} autoComplete="email" className={field} /></div>
        <div><label className="eyebrow" htmlFor="phone">Phone</label><input id="phone" name="phone" type="tel" defaultValue={state.values?.phone} inputMode="tel" autoComplete="tel" className={field} /></div>
      </div>
      <div><label className="eyebrow" htmlFor="message">Message</label><textarea id="message" name="message" rows={4} defaultValue={state.values?.message} required className={field} /></div>
      <input name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      {state.error && <p role="alert" className="text-sm text-red-800">{state.error}</p>}
      <button className="btn btn-solid" disabled={pending}>{pending ? "Sending…" : "Send message"}</button>
    </form>
  );
}
