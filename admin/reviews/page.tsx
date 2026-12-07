import { requireAdmin } from "@/lib/auth";
import { listReviewsAdmin } from "@/lib/admin/reviews";
import { addReviewAction, deleteReviewAction, reviewStatusAction } from "@/lib/actions/manage";
import { pool } from "@/lib/db";
import { Flash, L, box, field } from "@/components/admin/ui";
import { fmtDate } from "@/lib/time";

export const metadata = { title: "Reviews" };

export default async function Reviews({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [rows, staff] = await Promise.all([listReviewsAdmin(), pool.query<{ id: number; display_name: string }>("SELECT id, display_name FROM staff WHERE is_active ORDER BY display_name")]);
  const btn = (id: number, status: string, label: string) => (
    <form action={reviewStatusAction} className="inline"><input type="hidden" name="id" value={id} /><input type="hidden" name="status" value={status} /><button className="underline mr-4">{label}</button></form>);
  return (
    <div>
      <h1 className="text-3xl">Reviews</h1>
      <p className="mt-2 text-sm text-stone max-w-2xl">Customers can review a visit once it is completed. Reviews stay hidden until you publish them. Only published reviews show on the website.</p>
      <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      <ul className="border-y border-champagne divide-y divide-champagne">
        {rows.map((r) => (
          <li key={r.id} className="py-4 grid gap-2 md:grid-cols-[1fr_auto]">
            <div><p><b className="font-medium">{r.display_name}</b> <span role="img" aria-label={`${r.rating} out of 5`}>{"★".repeat(r.rating)}{"☆".repeat(5 - r.rating)}</span> <span className="text-xs text-stone">· {r.status}{r.source === "manual" ? " · added by you" : ""}{r.staff ? ` · ${r.staff}` : ""} · {fmtDate(new Date(r.created_at))}</span></p>
              {r.comment && <p className="mt-1 text-sm">{r.comment}</p>}</div>
            <div className="text-sm">{r.status !== "approved" && btn(r.id, "approved", "Publish")}{r.status !== "hidden" && btn(r.id, "hidden", "Hide")}
              <form action={deleteReviewAction} className="inline"><input type="hidden" name="id" value={r.id} /><button className="underline text-red-900">Delete</button></form></div>
          </li>
        ))}
        {rows.length === 0 && <li className="py-6 text-sm text-stone">No reviews yet.</li>}
      </ul>
      <form action={addReviewAction} className={`${box} mt-10 grid gap-x-8 gap-y-5 md:grid-cols-2 max-w-3xl`}>
        <h2 className="md:col-span-2 text-xl">Add a real testimonial you already have</h2>
        <div><L htmlFor="r-n">Name to show</L><input id="r-n" name="name" maxLength={60} className={field} /></div>
        <div><L htmlFor="r-r">Rating (1 to 5)</L><input id="r-r" name="rating" inputMode="numeric" maxLength={1} defaultValue="5" className={field} /></div>
        <div className="md:col-span-2"><L htmlFor="r-c">What they said</L><textarea id="r-c" name="comment" rows={3} maxLength={800} className={field} /></div>
        <div><L htmlFor="r-s">About stylist (optional)</L><select id="r-s" name="staffId" className={field}><option value="">Salon in general</option>{staff.rows.map((s) => <option key={s.id} value={s.id}>{s.display_name}</option>)}</select></div>
        <div className="md:col-span-2"><button className="btn btn-solid">Add &amp; publish</button><p className="mt-2 text-xs text-stone">Only add genuine customer feedback.</p></div>
      </form>
    </div>
  );
}
