import { addDays, localDate } from "@/lib/time";
import { requireAdmin } from "@/lib/auth";
import { cutoffFor, preview } from "@/lib/admin/retention";
import { BookingError } from "@/lib/errors";
import { archiveAction, clearDemoAction, deleteOldAction, loadDemoAction, unarchiveAction } from "@/lib/actions/manage";
import { demoStatus } from "@/lib/admin/demo";
import { pool } from "@/lib/db";
import { Check, Flash, L, box, field } from "@/components/admin/ui";

export const metadata = { title: "Data & cleanup" };

const PRESETS = [["3m", "Older than 3 months"], ["6m", "Older than 6 months"], ["1y", "Older than 1 year"], ["custom", "Before a date I choose"]] as const;

export default async function Data({ searchParams }: { searchParams: Promise<{ error?: string; done?: string; preset?: string; custom?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  let cut: string | null = null, pv: Awaited<ReturnType<typeof preview>> | null = null, perr = "";
  if (sp.preset) { try { cut = cutoffFor(sp.preset, sp.custom); pv = await preview(cut); } catch (e) { if (e instanceof BookingError) perr = e.message; else throw e; } }
  const archived = (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM appointments WHERE archived_at IS NOT NULL")).rows[0].n;
  const demo = await demoStatus();
  const hidden = <>
    <input type="hidden" name="preset" value={sp.preset ?? ""} /><input type="hidden" name="custom" value={sp.custom ?? ""} /></>;
  return (
    <div className="max-w-3xl">
      <h1 className="text-3xl">Data &amp; cleanup</h1>
      <section className={`${box} mt-6`} aria-labelledby="bk-h">
        <h2 id="bk-h" className="text-xl">Full backup</h2>
        <p className="mt-1 text-sm text-stone">One file with all your bookings, customers, services, staff, payments, reviews and settings. Passwords are never included. Save it somewhere safe, for example your own drive, every week.</p>
        <p className="mt-3"><a className="btn btn-solid" href="/admin/api/backup" download>Download full backup</a></p>
      </section>
      <p className="mt-2 text-sm text-stone">Keep the system quick and tidy. <b>Archive</b> hides old finished bookings from the bookings list (reports and customer history still count them). <b>Delete</b> removes them for good. Only finished bookings (completed, cancelled, rejected, expired, no-show) older than 30 days are ever touched. Upcoming and active bookings are never affected.</p>
      <div className="mt-6"><Flash error={sp.error ?? perr} done={sp.done} /></div>

      <form method="get" className={`${box} grid gap-4`}>
        <h2 className="text-xl">1. Choose how old</h2>
        <div><L htmlFor="d-p">Records</L><select id="d-p" name="preset" defaultValue={sp.preset ?? "6m"} className={field}>{PRESETS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><L htmlFor="d-c">Custom date (only for “before a date”)</L><input id="d-c" type="date" name="custom" defaultValue={sp.custom ?? ""} className={field} /></div>
        <div><button className="btn btn-line">Preview what would change</button></div>
      </form>

      {pv && cut && (<>
        <section className={`${box} mt-6`} aria-labelledby="d-pv"><h2 id="d-pv" className="text-xl">Preview · before {cut}</h2>
          <ul className="mt-3 text-sm space-y-1"><li>{pv.to_delete} finished booking{pv.to_delete === 1 ? "" : "s"} ({pv.completed} completed) · {pv.to_archive} not yet archived</li><li>{pv.messages} handled contact message{pv.messages === 1 ? "" : "s"}</li><li>{pv.customers} customer{pv.customers === 1 ? "" : "s"} with no recent or active bookings</li></ul>
          <p className="mt-4"><a className="btn btn-line" href={`/admin/api/export?type=archive&preset=${sp.preset}&custom=${sp.custom ?? ""}`}>Download these bookings first (CSV)</a></p>
        </section>
        <form action={archiveAction} className={`${box} mt-6`}>{hidden}<h2 className="text-xl">2a. Archive (safe, reversible)</h2><p className="mt-2 text-sm text-stone">Hides {pv.to_archive} booking{pv.to_archive === 1 ? "" : "s"} from the bookings list.</p><button className="btn btn-solid mt-4" disabled={pv.to_archive === 0}>Archive</button></form>
        <form action={deleteOldAction} className={`${box} mt-6 border-red-800/40`}>{hidden}<h2 className="text-xl text-red-900">2b. Delete permanently</h2>
          <p className="mt-2 text-sm">This cannot be undone. Payments and receipts of these bookings are deleted too. Download the CSV above first if you need the figures for your accounts.</p>
          <div className="mt-3"><Check name="messages" label="Also delete handled contact messages" defaultChecked /><Check name="customers" label="Also delete customers who have no bookings left" hint="Their reviews stay, with the name they chose." /></div>
          <div className="mt-3"><Check name="exported" label="I have downloaded the CSV backup above" hint="Required. Deleted data cannot be recovered." /></div>
          <div className="mt-3 max-w-xs"><L htmlFor="d-conf">Type DELETE to confirm</L><input id="d-conf" name="confirm" autoComplete="off" className={field} /></div>
          <button className="btn btn-solid mt-4" disabled={pv.to_delete === 0 && pv.messages === 0}>Delete permanently</button></form>
      </>)}

      <form action={unarchiveAction} className={`${box} mt-6`}><h2 className="text-xl">Archived bookings</h2><p className="mt-2 text-sm text-stone">{archived} booking{archived === 1 ? " is" : "s are"} archived. View them under Bookings → “Show archived”.</p><button className="btn btn-line mt-4" disabled={archived === 0}>Restore all archived bookings</button></form>

      <section aria-labelledby="demo-h" className={`${box} mt-10`}>
        <h2 id="demo-h" className="text-xl">Sample data (for demos)</h2>
        <p className="mt-2 text-sm text-stone max-w-2xl">Fills the system with about 90 days of made-up bookings, customers, payments, receipts, vouchers, reviews and requests so you can try reports, the customer visit filter and reminders. Everything is labelled &ldquo;demo&rdquo; (customer emails end in @demo.bellissimo.test) and your real data is never changed.</p>
        <p className="mt-3 text-sm">{demo.loaded ? <>Sample data is loaded: <b>{demo.customers}</b> customers, <b>{demo.appointments}</b> bookings, <b>{demo.reviews}</b> reviews.</> : "No sample data loaded."}</p>
        <div className="mt-4 flex flex-wrap gap-3">
          <form action={loadDemoAction}><button className="btn btn-solid">{demo.loaded ? "Reload sample data" : "Load sample data"}</button></form>
          {demo.loaded && <a className="btn btn-line" href={`/admin/insights?from=${addDays(localDate(new Date()), -89)}&to=${localDate(new Date())}`}>View the 90 days in Insights</a>}
          {demo.loaded && <form action={clearDemoAction}><button className="btn btn-line">Remove sample data</button></form>}
        </div>
        <p className="mt-3 text-xs text-stone">Remove it before the salon goes live, otherwise the demo figures will be mixed into your real reports.</p>
      </section>
    </div>
  );
}
