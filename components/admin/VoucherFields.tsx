import { Check, L, field } from "@/components/admin/ui";
import type { listVouchers } from "@/lib/admin/offers";

export function VoucherFields({ v }: { v?: Awaited<ReturnType<typeof listVouchers>>[number] }) {
  const k = v?.kind ?? "percent";
  return (<>
    <div><L htmlFor="v-kind">Type</L><select id="v-kind" name="kind" defaultValue={k} className={field}><option value="percent">Percent off</option><option value="amount">Fixed amount off</option><option value="gift">Gift voucher (a stored value)</option></select></div>
    <div><L htmlFor="v-code">Code</L><input id="v-code" name="code" defaultValue={v?.code ?? ""} maxLength={24} placeholder="Leave blank to generate" className={`${field} uppercase`} /></div>
    <div><L htmlFor="v-pct">Percent (for percent type)</L><input id="v-pct" name="percent" inputMode="numeric" defaultValue={v?.percent_off ?? ""} className={field} /></div>
    <div><L htmlFor="v-amt">Amount in Rs. (fixed or gift)</L><input id="v-amt" name="amount" inputMode="numeric" defaultValue={v?.amount_off ?? ""} className={field} /></div>
    <div><L htmlFor="v-min">Minimum booking (Rs.)</L><input id="v-min" name="minSpend" inputMode="numeric" defaultValue={v?.min_spend_pkr || ""} className={field} /></div>
    <div><L htmlFor="v-max">Max uses (blank = unlimited)</L><input id="v-max" name="maxUses" inputMode="numeric" defaultValue={v?.max_uses ?? ""} className={field} /></div>
    <div><L htmlFor="v-from">Valid from</L><input id="v-from" type="date" name="startsOn" defaultValue={v?.starts_on ?? ""} className={field} /></div>
    <div><L htmlFor="v-to">Valid until</L><input id="v-to" type="date" name="endsOn" defaultValue={v?.ends_on ?? ""} className={field} /></div>
    <div><L htmlFor="v-buy">Bought by (gift)</L><input id="v-buy" name="buyer" defaultValue={v?.buyer_name ?? ""} maxLength={80} className={field} /></div>
    <div><L htmlFor="v-rec">For (gift recipient)</L><input id="v-rec" name="recipient" defaultValue={v?.recipient_name ?? ""} maxLength={80} className={field} /></div>
    <div className="md:col-span-2"><L htmlFor="v-note">Internal note</L><input id="v-note" name="note" defaultValue={v?.note ?? ""} maxLength={200} className={field} /></div>
    {v && <div><Check name="active" label="Active" defaultChecked={v.is_active} /></div>}
  </>);
}

