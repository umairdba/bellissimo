"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

/** Phone-only sticky action bar: the two things a visitor on a phone wants most. Hidden on the booking pages themselves. */
export function MobileBookBar({ phone }: { phone: string }) {
  const path = usePathname();
  if (path.startsWith("/book") || path.startsWith("/admin")) return null;
  return (
    <div className="on-dark fixed inset-x-0 bottom-0 z-30 sm:hidden border-t border-white/10 bg-nav/95 px-4 py-3 backdrop-blur-sm" data-mobile-bar>
      <div className="flex gap-3">
        <a href={`tel:${phone}`} className="btn btn-line text-ivory !min-h-12 flex-1 !px-3">Call</a>
        <Link href="/book" className="btn btn-solid !min-h-12 flex-[2] !px-3">Book now</Link>
      </div>
    </div>
  );
}
