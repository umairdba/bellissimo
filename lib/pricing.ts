import { BookingError } from "./errors";

/**
 * Pure pricing engine. No database access, so every rule is unit-testable.
 *
 * Offers that can apply to a booking: a package price, the default "everyone" discount,
 * a loyalty reward, and one voucher (percent / fixed / gift).
 *  - stacking "best":  only the single largest saving is used.
 *  - stacking "stack": package first, then the percentages, then the voucher, each on what is left.
 * The advance is never discounted away: total never drops below min(advance, subtotal),
 * so the slot is always secured by a real payment.
 */
export interface PkgInput { id: number; name: string; price: number; serviceIds: number[] }
export interface VoucherInput { code: string; kind: "percent" | "amount" | "gift"; percent?: number; amount?: number; minSpend?: number }
export interface PricingInput {
  services: { id: number; price: number }[];
  pkg?: PkgInput | null;
  defaultOffer?: { percent: number; label: string } | null;
  /** quiet-hour offer: `eligibleTotal` is the part of the bill the percentage applies to */
  slowHour?: { percent: number; label: string; eligibleTotal: number } | null;
  /** active membership: a percentage off every booking while it lasts */
  member?: { percent: number; label: string } | null;
  /** birthday gift, applied once in the owner's birthday window */
  birthday?: { percent: number; label: string } | null;
  loyalty?: { percent: number; label: string } | null;
  /** For amount vouchers `amount` is the fixed value; for gift vouchers it is the remaining balance. */
  voucher?: VoucherInput | null;
  stacking: "best" | "stack";
  advance: number;
}
export type DiscountKey = "package" | "default" | "slowhour" | "member" | "birthday" | "loyalty" | "voucher";
export interface DiscountLine { key: DiscountKey; label: string; amount: number; code?: string }
export interface Pricing { subtotal: number; lines: DiscountLine[]; discount: number; total: number; advance: number; payAtSalon: number; packageId: number | null }

const pct = (base: number, p: number) => Math.floor((base * p) / 100);

export function computePricing(i: PricingInput): Pricing {
  const subtotal = i.services.reduce((n, s) => n + s.price, 0);
  const advance = Math.min(Math.max(0, Math.floor(i.advance)), subtotal);
  const maxDiscount = Math.max(0, subtotal - advance);

  if (i.voucher?.minSpend && subtotal < i.voucher.minSpend)
    throw new BookingError(`This voucher needs a booking of at least Rs. ${i.voucher.minSpend.toLocaleString("en-PK")}.`);

  // package only counts when every service in it is part of the booking
  const ids = new Set(i.services.map((s) => s.id));
  const pkgOk = !!i.pkg && i.pkg.serviceIds.length > 0 && i.pkg.serviceIds.every((id) => ids.has(id));
  const pkgBase = pkgOk ? i.services.filter((s) => i.pkg!.serviceIds.includes(s.id)).reduce((n, s) => n + s.price, 0) : 0;
  const pkgSaving = pkgOk ? Math.max(0, pkgBase - i.pkg!.price) : 0;

  const candidates = (base: number, includePkg: boolean): DiscountLine[] => {
    const out: DiscountLine[] = [];
    if (includePkg && pkgSaving > 0) out.push({ key: "package", label: `Package: ${i.pkg!.name}`, amount: pkgSaving });
    if (i.voucher) {
      const v = i.voucher;
      const amt = v.kind === "percent" ? pct(base, v.percent ?? 0) : Math.min(v.amount ?? 0, base);
      if (amt > 0) out.push({ key: "voucher", label: v.kind === "gift" ? `Gift voucher ${v.code}` : `Voucher ${v.code}`, amount: amt, code: v.code });
    }
    if (i.member && i.member.percent > 0) out.push({ key: "member", label: i.member.label, amount: pct(base, i.member.percent) });
    if (i.birthday && i.birthday.percent > 0) out.push({ key: "birthday", label: i.birthday.label, amount: pct(base, i.birthday.percent) });
    if (i.loyalty && i.loyalty.percent > 0) out.push({ key: "loyalty", label: i.loyalty.label, amount: pct(base, i.loyalty.percent) });
    if (i.slowHour && i.slowHour.percent > 0) out.push({ key: "slowhour", label: i.slowHour.label, amount: pct(Math.min(i.slowHour.eligibleTotal, base), i.slowHour.percent) });
    if (i.defaultOffer && i.defaultOffer.percent > 0) out.push({ key: "default", label: i.defaultOffer.label, amount: pct(base, i.defaultOffer.percent) });
    return out.filter((l) => l.amount > 0);
  };

  let lines: DiscountLine[] = [];
  if (i.stacking === "best") {
    // candidates are already listed in tie-break preference order; first max wins
    lines = candidates(subtotal, true).reduce<DiscountLine[]>((best, l) => (best.length === 0 || l.amount > best[0].amount ? [l] : best), []);
  } else {
    let running = subtotal;
    const order: DiscountKey[] = ["package", "default", "slowhour", "member", "birthday", "loyalty", "voucher"];
    for (const k of order) {
      const l = candidates(running, true).find((x) => x.key === k);
      if (l && l.amount > 0) { const amt = Math.min(l.amount, running); lines.push({ ...l, amount: amt }); running -= amt; }
    }
  }

  // never discount below the advance: trim from the last line backwards
  let over = lines.reduce((n, l) => n + l.amount, 0) - maxDiscount;
  for (let k = lines.length - 1; k >= 0 && over > 0; k--) {
    const cut = Math.min(lines[k].amount, over);
    lines[k] = { ...lines[k], amount: lines[k].amount - cut }; over -= cut;
  }
  lines = lines.filter((l) => l.amount > 0);

  const discount = lines.reduce((n, l) => n + l.amount, 0);
  const total = subtotal - discount;
  const usedPkg = lines.some((l) => l.key === "package");
  return { subtotal, lines, discount, total, advance, payAtSalon: total - advance, packageId: usedPkg ? i.pkg!.id : null };
}

/** Stamp-card maths: visits already completed -> where the customer stands. */
export function loyaltyProgress(completedVisits: number, every: number) {
  const n = Math.max(1, Math.floor(every));
  const stamps = completedVisits % n;
  return { stamps, every: n, untilReward: n - stamps, nextIsReward: (completedVisits + 1) % n === 0 };
}
