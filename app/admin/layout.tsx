import type { Metadata } from "next";
import Link from "next/link";
import { getAdmin } from "@/lib/auth";
import { logout } from "@/lib/actions/admin";
import { pool } from "@/lib/db";
import { expireHolds } from "@/lib/booking";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const NAV: { href: string; label: string; owner?: boolean }[] = [
  { href: "/admin", label: "Dashboard" }, { href: "/admin/appointments", label: "Bookings" }, { href: "/admin/payments", label: "Payments" },
  { href: "/admin/requests", label: "Requests" }, { href: "/admin/reminders", label: "Reminders" },
  { href: "/admin/customers", label: "Customers" }, { href: "/admin/reviews", label: "Reviews" }, { href: "/admin/reports", label: "Reports" }, { href: "/admin/insights", label: "Insights", owner: true }, { href: "/admin/win-back", label: "Win back" }, { href: "/admin/inventory", label: "Inventory" }, { href: "/admin/expenses", label: "Expenses", owner: true }, { href: "/admin/messages", label: "Messages" },
  { href: "/admin/offers", label: "Offers", owner: true }, { href: "/admin/club", label: "Members", owner: true }, { href: "/admin/waitlist", label: "Waiting list" }, { href: "/admin/slow-hours", label: "Slow hours", owner: true }, { href: "/admin/features", label: "Features", owner: true },
  { href: "/admin/services", label: "Services", owner: true }, { href: "/admin/staff", label: "Staff", owner: true },
  { href: "/admin/settings", label: "Settings", owner: true }, { href: "/admin/activity", label: "Activity", owner: true }, { href: "/admin/poster", label: "Poster" }, { href: "/admin/data", label: "Data", owner: true }, { href: "/admin/account", label: "Account" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await getAdmin();
  let pending = 0, unread = 0, reqs = 0, revs = 0;
  if (admin) {
    await expireHolds();
    const r = await pool.query<{ p: number; m: number; q: number; v: number }>("SELECT (SELECT count(*) FROM appointments WHERE status = 'payment_submitted')::int AS p, (SELECT count(*) FROM contact_messages WHERE handled_at IS NULL)::int AS m, (SELECT count(*) FROM reschedule_requests WHERE status = 'pending')::int AS q, (SELECT count(*) FROM reviews WHERE status = 'pending')::int AS v");
    pending = r.rows[0].p; unread = r.rows[0].m; reqs = r.rows[0].q; revs = r.rows[0].v;
  }
  const badge = (n: number) => n > 0 && <span className="ml-1.5 inline-block min-w-5 rounded-full bg-champagne px-1.5 text-center text-[0.7rem] text-ink">{n}</span>;
  return (
    <>
      <header className="bg-ink text-ivory print:hidden">
        <div className="wrap py-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-2">
          <p className="font-[family-name:var(--font-display)] text-lg">Bellissimo <span className="text-champagne text-sm">Admin{admin?.role === "viewer" ? " · read-only" : ""}</span></p>
          {admin && (
            <nav aria-label="Admin" className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm">
              {NAV.filter((n) => !n.owner || admin.role === "admin").map((n) => (
                <Link key={n.href} href={n.href} className="inline-block px-2.5 py-1.5 hover:text-champagne">
                  {n.label}{n.href === "/admin/payments" && badge(pending)}{n.href === "/admin/messages" && badge(unread)}{n.href === "/admin/requests" && badge(reqs)}{n.href === "/admin/reviews" && badge(revs)}
                </Link>
              ))}
              <form action={logout}><button className="px-2.5 py-1.5 text-ivory/70 hover:text-ivory">Sign out</button></form>
            </nav>
          )}
        </div>
      </header>
      {admin?.role === "viewer" && (
        <p data-readonly-banner className="bg-champagne/40 border-b border-champagne text-center text-sm py-2 px-4"><b>Read-only login.</b> You can look at everything here, but nothing can be changed, confirmed or exported.</p>
      )}
      <main id="main" data-readonly={admin?.role === "viewer" ? "true" : undefined} className="flex-1 wrap py-10 w-full">{children}</main>
    </>
  );
}
