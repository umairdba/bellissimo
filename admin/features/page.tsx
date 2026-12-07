import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { getBanner, getFeatures } from "@/lib/admin/features";
import { saveBannerAction, saveFeaturesAction } from "@/lib/actions/manage";
import { Check, Flash, L, box, field } from "@/components/admin/ui";

export const metadata = { title: "Features" };

export default async function Features({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams; const f = await getFeatures(); const b = await getBanner();
  return (
    <div className="space-y-8 max-w-3xl">
      <div><h1 className="text-3xl">Features</h1><p className="mt-2 text-sm text-stone">Switch optional features on or off. Changes are live straight away.</p></div>
      <Flash error={sp.error} done={sp.done} />
      <form action={saveFeaturesAction} className={`${box} space-y-6`}>
        <div>
          <Check name="slowHour" label="Slow-hour discounts" defaultChecked={f.slowHour} hint="Automatic discounts for quiet days and times. Set the days, hours and percentages on the Slow hours page." />
          <div className="ml-8"><Check name="slowHourShow" label="Show the discount on the website" defaultChecked={f.slowHourShow} hint="Customers see “10% off” on eligible time slots and on the services page." /></div>
          <p className="ml-8 mt-1 text-sm"><Link href="/admin/slow-hours" className="underline underline-offset-4">Manage slow-hour rules →</Link></p>
        </div>
        <div>
          <Check name="styleFinder" label="“Find your style” page" defaultChecked={f.styleFinder} hint="A page where customers add a photo and see which haircuts and beards suit their face shape. Hidden from the website and menu while this is off." />
        </div>
        <div>
          <Check name="tryon" label="AI “See it on me” photo preview" defaultChecked={f.tryon} hint="Shows the customer a style on their own photo. It needs a paid AI key in the server settings (.env) and costs money per preview. Leave it off unless you have one. Nothing is sent to any AI service while it is off." />
        </div>
        <button className="btn btn-solid">Save</button>
      </form>
      <form action={saveBannerAction} className={`${box} space-y-5`}>
        <div><h2 className="text-xl">Offer banner</h2><p className="mt-1 text-sm text-stone">A thin message across the top of every public page, for example “Eid offer: 20% off facials until Sunday”. It switches itself off after the end date.</p></div>
        <Check name="enabled" label="Show the banner" defaultChecked={b.enabled} />
        <div><L htmlFor="bn-text">Message (up to 140 characters)</L><input id="bn-text" name="text" defaultValue={b.text} maxLength={140} className={field} /></div>
        <div><L htmlFor="bn-link">Link (optional: a page like /packages, or a full https:// address)</L><input id="bn-link" name="link" defaultValue={b.link} className={field} /></div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><L htmlFor="bn-from">Starts (optional)</L><input id="bn-from" name="from" type="date" defaultValue={b.from} className={field} /></div>
          <div><L htmlFor="bn-to">Ends (optional)</L><input id="bn-to" name="to" type="date" defaultValue={b.to} className={field} /></div>
        </div>
        <button className="btn btn-solid">Update banner</button>
      </form>
      <p className="text-sm text-stone">Other things you control elsewhere: loyalty card, vouchers and packages under <Link href="/admin/offers" className="underline underline-offset-4">Offers</Link>; prices and availability under <Link href="/admin/services" className="underline underline-offset-4">Services</Link>; staff commission under <Link href="/admin/staff" className="underline underline-offset-4">Staff</Link>.</p>
    </div>
  );
}
