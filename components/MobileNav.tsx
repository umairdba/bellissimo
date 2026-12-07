"use client";
import Link from "next/link";
import { useState } from "react";

export function MobileNav({ items }: { items: { href: string; label: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="lg:hidden">
      <button
        type="button" aria-expanded={open} aria-controls="mobile-menu"
        onClick={() => setOpen((o) => !o)}
        className="h-10 px-3 text-[0.78rem] tracking-[0.16em] uppercase border border-ink/30"
      >{open ? "Close" : "Menu"}</button>
      {open && (
        <nav id="mobile-menu" aria-label="Mobile" className="absolute left-0 right-0 top-full bg-ivory border-b border-champagne shadow-sm">
          <ul className="wrap py-4">
            {items.map((n) => (
              <li key={n.href}>
                <Link href={n.href} onClick={() => setOpen(false)} className="block py-3 text-lg font-[family-name:var(--font-display)] border-b border-champagne/70">{n.label}</Link>
              </li>
            ))}
            <li className="pt-4"><Link href="/book" onClick={() => setOpen(false)} className="btn btn-solid w-full">Book an Appointment</Link></li>
          </ul>
        </nav>
      )}
    </div>
  );
}
