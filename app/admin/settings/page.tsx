import { requireAdmin } from "@/lib/auth";
import { readAll } from "@/lib/admin/settings";
import { saveBookingAction, saveHoursAction, savePaymentsAction, saveProfileAction } from "@/lib/actions/manage";
import { SampleBadge } from "@/components/Badge";
import { Check, Flash, L, box, field } from "@/components/admin/ui";

export const metadata = { title: "Settings" };
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ORDER = [1, 2, 3, 4, 5, 6, 0];

export default async function Settings({ searchParams }: { searchParams: Promise<{ error?: string; done?: string }> }) {
  await requireAdmin("admin");
  const sp = await searchParams;
  const { v, branch } = await readAll();
  const pm = v["payment.methods"], wa = v["payment.whatsapp"], hrs = v["salon.hours"]?.days ?? {}, soc = v["salon.social"] ?? {};
  return (
    <div className="space-y-16">
      <div>
        <h1 className="text-3xl">Settings</h1>
        <p className="mt-2 text-sm text-stone max-w-2xl">Everything here is live on the website and booking page as soon as you save.</p>
        <div className="mt-6"><Flash error={sp.error} done={sp.done} /></div>
      </div>

      <section id="payments" aria-labelledby="h-pay">
        <h2 id="h-pay" className="text-2xl">Payment details {(pm?.placeholder || wa?.placeholder) && <SampleBadge>Demo values</SampleBadge>}</h2>
        <p className="mt-1 text-sm text-stone max-w-2xl">Shown to customers on their booking page after they reserve a time. Customers send their receipt to the WhatsApp number below.</p>
        <form action={savePaymentsAction} className={`${box} mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2`}>
          <div className="md:col-span-2 max-w-sm"><L htmlFor="s-wa">WhatsApp number for receipts</L><input id="s-wa" name="whatsapp" type="tel" defaultValue={wa?.number ? "0" + String(wa.number).slice(2) : ""} required className={field} placeholder="0300 0000001" />
            <p className="text-xs text-stone mt-1">The customer&rsquo;s booking page opens a chat with this number.</p></div>
          <fieldset><legend className="eyebrow mb-1">Bank transfer</legend><Check name="bank_on" label="Offer bank transfer" defaultChecked={pm?.bank_transfer?.enabled} />
            <div className="space-y-4 mt-2"><div><L htmlFor="b-n">Bank</L><input id="b-n" name="bank_name" defaultValue={pm?.bank_transfer?.bank} className={field} /></div>
              <div><L htmlFor="b-t">Account title</L><input id="b-t" name="bank_title" defaultValue={pm?.bank_transfer?.account_title} className={field} /></div>
              <div><L htmlFor="b-i">IBAN / account number</L><input id="b-i" name="bank_iban" defaultValue={pm?.bank_transfer?.iban} className={field} /></div></div></fieldset>
          <div className="space-y-8">
            <fieldset><legend className="eyebrow mb-1">Easypaisa</legend><Check name="ep_on" label="Offer Easypaisa" defaultChecked={pm?.easypaisa?.enabled} />
              <div className="grid sm:grid-cols-2 gap-4 mt-2"><div><L htmlFor="e-n">Mobile number</L><input id="e-n" name="ep_number" defaultValue={pm?.easypaisa?.number} className={field} /></div><div><L htmlFor="e-t">Account title</L><input id="e-t" name="ep_title" defaultValue={pm?.easypaisa?.account_title} className={field} /></div></div></fieldset>
            <fieldset><legend className="eyebrow mb-1">JazzCash</legend><Check name="jc_on" label="Offer JazzCash" defaultChecked={pm?.jazzcash?.enabled} />
              <div className="grid sm:grid-cols-2 gap-4 mt-2"><div><L htmlFor="j-n">Mobile number</L><input id="j-n" name="jc_number" defaultValue={pm?.jazzcash?.number} className={field} /></div><div><L htmlFor="j-t">Account title</L><input id="j-t" name="jc_title" defaultValue={pm?.jazzcash?.account_title} className={field} /></div></div></fieldset>
          </div>
          <div className="md:col-span-2"><button className="btn btn-solid">Save payment details</button></div>
        </form>
      </section>

      <section id="booking" aria-labelledby="h-book">
        <h2 id="h-book" className="text-2xl">Booking rules</h2>
        <form action={saveBookingAction} className={`${box} mt-5 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3`}>
          <div><L htmlFor="r-a">Advance payment (Rs.)</L><input id="r-a" name="advance" type="number" min={1} max={100000} defaultValue={v["booking.advance_pkr"]} required className={field} /><p className="text-xs text-stone mt-1">Applies to new bookings only. Never more than the service total.</p></div>
          <div><L htmlFor="r-h">Time to send the receipt (minutes)</L><input id="r-h" name="hold" type="number" min={5} max={120} defaultValue={v["booking.hold_minutes"]} required className={field} /><p className="text-xs text-stone mt-1">How long the slot is held while the customer pays.</p></div>
          <div><L htmlFor="r-r">Time for you to verify (hours)</L><input id="r-r" name="review" type="number" min={1} max={168} defaultValue={v["booking.review_hours"] ?? 24} required className={field} /><p className="text-xs text-stone mt-1">After the customer says they paid, the slot stays reserved this long.</p></div>
          <div><L htmlFor="r-i">Time-slot spacing (minutes)</L><select id="r-i" name="interval" defaultValue={v["booking.slot_interval_min"]} className={field}>{[5, 10, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n}</option>)}</select></div>
          <div><L htmlFor="r-l">Minimum notice (minutes)</L><input id="r-l" name="lead" type="number" min={0} max={2880} defaultValue={v["booking.min_lead_minutes"]} required className={field} /></div>
          <div><L htmlFor="r-q">&ldquo;Book right now&rdquo; notice (minutes)</L><input id="r-q" name="quickLead" type="number" min={30} max={240} defaultValue={Math.max(30, Number(v["booking.quick_lead_min"] ?? 30))} required className={field} /><p className="text-xs text-stone mt-1">Shortest notice for the customer&rsquo;s &ldquo;next 30 min / 1 hour&rdquo; buttons. Normal bookings still use the minimum notice above.</p></div>
          <div><L htmlFor="r-d">Customers can book up to (days ahead)</L><input id="r-d" name="maxDays" type="number" min={1} max={365} defaultValue={v["booking.max_advance_days"]} required className={field} /></div>
          <div className="sm:col-span-2 lg:col-span-3"><L htmlFor="r-p">Policy text shown to customers</L><textarea id="r-p" name="policy" rows={3} maxLength={1000} defaultValue={v["booking.policy_text"]} className={`${field} border border-ink/30 p-2`} /></div>
          <div className="sm:col-span-2 lg:col-span-3"><button className="btn btn-solid">Save booking rules</button></div>
        </form>
      </section>

      <section id="hours" aria-labelledby="h-hrs">
        <h2 id="h-hrs" className="text-2xl">Opening hours {v["salon.hours"]?.verified === false && <SampleBadge>Unconfirmed</SampleBadge>}</h2>
        <form action={saveHoursAction} className={`${box} mt-5`}>
          <ul className="divide-y divide-champagne">
            {ORDER.map((d) => { const h = hrs[String(d)]; return (
              <li key={d} className="py-2.5 grid gap-x-6 gap-y-1 sm:grid-cols-[10rem_1fr] items-center">
                <Check name={`open_${d}`} label={DAYS[d]} defaultChecked={!!h} />
                <div className="flex items-center gap-2 text-sm"><label className="sr-only" htmlFor={`hf${d}`}>{DAYS[d]} opens</label><input id={`hf${d}`} type="time" name={`from_${d}`} defaultValue={h?.[0] ?? "10:00"} className={`${field} w-28`} /> to <label className="sr-only" htmlFor={`ht${d}`}>{DAYS[d]} closes</label><input id={`ht${d}`} type="time" name={`to_${d}`} defaultValue={h?.[1] ?? "22:00"} className={`${field} w-28`} /></div>
              </li>); })}
          </ul>
          <button className="btn btn-solid mt-5">Save opening hours</button>
        </form>
      </section>

      <section id="profile" aria-labelledby="h-prof">
        <h2 id="h-prof" className="text-2xl">Salon details</h2>
        <form action={saveProfileAction} className={`${box} mt-5 grid gap-x-10 gap-y-6 md:grid-cols-2`}>
          <div><L htmlFor="p-t">Tagline</L><input id="p-t" name="tagline" defaultValue={v["salon.tagline"]} required className={field} /></div>
          <div><L htmlFor="p-p">Phone</L><input id="p-p" name="phone" type="tel" defaultValue={branch.phone} required className={field} /></div>
          <div className="md:col-span-2"><L htmlFor="p-a">Address</L><input id="p-a" name="address" defaultValue={branch.address} required maxLength={300} className={field} /></div>
          <div><L htmlFor="p-e">Email</L><input id="p-e" name="email" type="email" defaultValue={branch.email} required className={field} /></div>
          <div />
          <div><L htmlFor="p-f">Facebook link</L><input id="p-f" name="facebook" defaultValue={soc.facebook ?? ""} className={field} placeholder="https://www.facebook.com/…" /></div>
          <div><L htmlFor="p-i">Instagram link</L><input id="p-i" name="instagram" defaultValue={soc.instagram ?? ""} className={field} placeholder="https://www.instagram.com/…" /></div>
          <div className="md:col-span-2"><button className="btn btn-solid">Save salon details</button></div>
        </form>
      </section>
    </div>
  );
}
