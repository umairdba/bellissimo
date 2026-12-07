import { pool, type Queryable } from "../db";
import { getOfferConfig } from "../offers";
import { computePricing, type DiscountLine } from "../pricing";
import { slowHourMatch } from "../slowhour";
import { addDays, atLocal, fmtDate, fmtTime, hhmmOf, localDate, weekdayOf } from "../time";

/**
 * SAMPLE ("demo") data for the last ~90 days: a men's and a women's salon with walk-ins, staff, discounts, expenses,
 * product sales and stock, so every report has something real-looking to calculate from.
 * Everything it creates is recognisable and removable (see clearDemo):
 *  customers use @demo.bellissimo.test emails, vouchers start with DEMO-, packages/reviews say "(demo)",
 *  services/products/expenses/rules carry is_demo = true, and sample staff have the bio "Sample staff".
 */
export const DEMO_DOMAIN = "demo.bellissimo.test";
const SYSTEM_EMAIL = `demo-system@${DEMO_DOMAIN}`;
const SAMPLE_BIO = "Sample staff (demo)";

function rng(seed: number) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const FIRST_M = ["Ahmed", "Ali", "Bilal", "Hamza", "Usman", "Hassan", "Zain", "Faisal", "Imran", "Kamran", "Saad", "Talha", "Umair", "Waqas", "Danish", "Arslan", "Fahad", "Haris", "Junaid", "Kashif", "Mubashir", "Noman", "Owais", "Rizwan", "Salman", "Taimoor", "Yasir", "Zeeshan", "Adeel", "Babar", "Daniyal", "Ehsan", "Farhan", "Hashim", "Ibrahim", "Jawad", "Khurram", "Moeez", "Nabeel", "Osama"];
const FIRST_F = ["Ayesha", "Fatima", "Zainab", "Maryam", "Hira", "Sana", "Iqra", "Mahnoor", "Laiba", "Areeba", "Nimra", "Sadia", "Bushra", "Rabia", "Amna", "Komal", "Mehwish", "Sidra", "Tooba", "Anum", "Khadija", "Noor", "Hafsa", "Eman", "Saima", "Rukhsar", "Aleeza", "Dua", "Fiza", "Javeria", "Kinza", "Maham", "Nayab", "Rida", "Samina", "Tahira", "Urooj", "Warda", "Zoya", "Alina", "Beenish", "Ghazala", "Hina"];
const LAST = ["Khan", "Malik", "Butt", "Sheikh", "Chaudhry", "Raza", "Siddiqui", "Abbasi", "Qureshi", "Mirza", "Awan", "Gillani", "Hashmi", "Niazi", "Rana", "Javed", "Aslam", "Farooq", "Ansari", "Bhatti"];
const GOOD_M = ["Very professional and clean. Great haircut.", "Exactly the cut I asked for. Will be back.", "Friendly staff and no waiting. Happy with the fade.", "Neat beard shaping, good value.", "Relaxing visit, nice atmosphere."];
const GOOD_F = ["Loved my hair colour, exactly what I wanted.", "Bridal trial was so well planned. Thank you!", "Clean salon, polite staff and the facial was great.", "Keratin results are lovely. Worth it.", "Mehndi came out beautifully and on time."];
const OKAY = ["Good result, but I waited a little.", "Nice service. Slightly pricey for me."];
const BAD = ["Service was fine, but it started late."];

const WEIGHT_M: Record<string, number> = { haircut: 30, "fade-haircut": 20, "haircut-styling": 10, "french-beard": 12, shave: 6, "shave-steam": 4, "hair-wash": 3, "head-massage": 3, "kids-haircut": 4, "casmira-facial": 4, "dermarcos-facial": 2, "charcoal-mask": 2, manicure: 2, pedicure: 2, "kune-hair-dye": 2, "revlon-beard-dye": 2 };
const EXTRAS_M = ["french-beard", "shave", "hair-wash", "head-massage", "charcoal-mask"];

type Tag = "hair" | "colour" | "treat" | "skin" | "nails" | "wax" | "makeup";
const CAT: Record<Tag, string> = { hair: "haircuts-styling", colour: "colour", treat: "treatments", skin: "skin", nails: "hands-feet", wax: "beauty", makeup: "bridal" };
// slug, name, price (PKR), minutes, popularity weight, tag
const WOMEN: [string, string, number, number, number, Tag][] = [
  ["ladies-haircut", "Ladies Haircut", 1500, 45, 16, "hair"], ["layer-cut-blowdry", "Layer Cut & Blow Dry", 2200, 60, 7, "hair"], ["blow-dry", "Blow Dry & Styling", 1000, 40, 12, "hair"], ["hair-straightening-iron", "Straightening / Curls (Iron)", 1200, 40, 5, "hair"],
  ["global-hair-colour", "Global Hair Colour", 6500, 120, 6, "colour"], ["highlights", "Highlights (Full Head)", 9500, 150, 3, "colour"], ["root-touch-up", "Root Touch-up", 3000, 75, 7, "colour"], ["balayage", "Balayage", 14000, 180, 1.5, "colour"],
  ["keratin-treatment", "Keratin Treatment", 12000, 180, 2.5, "treat"], ["hair-spa", "Hair Spa & Conditioning", 2800, 60, 8, "treat"], ["hot-oil-massage", "Hot Oil Head Massage", 1200, 30, 6, "treat"], ["protein-treatment", "Protein Treatment", 4500, 90, 3, "treat"], ["rebonding", "Hair Rebonding", 15000, 240, 0.8, "treat"],
  ["basic-facial", "Basic Facial", 2500, 60, 9, "skin"], ["whitening-facial", "Whitening Facial", 4500, 75, 5, "skin"], ["cleanup", "Cleanup", 1800, 45, 9, "skin"], ["face-bleach", "Face Bleach", 800, 30, 6, "skin"], ["hydra-facial", "Hydra Facial", 8000, 75, 1.5, "skin"],
  ["manicure-w", "Manicure", 1500, 45, 8, "nails"], ["pedicure-w", "Pedicure", 2200, 60, 8, "nails"], ["mani-pedi", "Manicure + Pedicure", 3500, 100, 5, "nails"], ["gel-polish", "Gel Polish", 1500, 30, 5, "nails"], ["nail-extensions", "Nail Extensions", 4500, 90, 3, "nails"], ["nail-art", "Nail Art (per set)", 1500, 45, 3, "nails"],
  ["eyebrow-threading", "Eyebrow Threading", 300, 10, 22, "wax"], ["upper-lip-threading", "Upper Lip Threading", 150, 10, 12, "wax"], ["full-face-threading", "Full Face Threading", 700, 25, 8, "wax"], ["underarm-wax", "Underarm Wax", 400, 15, 7, "wax"], ["full-arms-wax", "Full Arms Wax", 1200, 30, 6, "wax"], ["full-legs-wax", "Full Legs Wax", 1800, 45, 5, "wax"],
  ["party-makeup", "Party Makeup", 6000, 75, 5, "makeup"], ["engagement-makeup", "Engagement / Walima Makeup", 12000, 120, 1.5, "makeup"], ["bridal-makeup", "Bridal Makeup (Barat)", 35000, 180, 0.9, "makeup"], ["bridal-package", "Bridal Package (Makeup, Hair & Dupatta Setting)", 55000, 300, 0.5, "makeup"],
  ["bridal-mehndi", "Bridal Mehndi", 8000, 150, 1.2, "makeup"], ["guest-mehndi", "Guest Mehndi (per hand)", 1500, 30, 3, "makeup"], ["event-hairstyle", "Event Hairstyle", 3500, 60, 5, "makeup"], ["saree-draping", "Saree / Dupatta Setting", 2000, 30, 2, "makeup"],
];
const EXTRAS_W = ["eyebrow-threading", "upper-lip-threading", "blow-dry", "hot-oil-massage", "gel-polish", "face-bleach"];
const BRIDAL = new Set(["bridal-makeup", "bridal-package", "engagement-makeup", "bridal-mehndi"]);

const SAMPLE_STAFF: { name: string; title: string; tags: Tag[]; pct: number; salary: number }[] = [
  { name: "Ayesha Siddiqui", title: "Senior Hair Stylist", tags: ["hair", "treat"], pct: 30, salary: 40000 },
  { name: "Sana Raza", title: "Colour Specialist", tags: ["hair", "colour", "treat"], pct: 28, salary: 40000 },
  { name: "Mehwish Qureshi", title: "Makeup & Bridal Artist", tags: ["makeup", "hair"], pct: 35, salary: 45000 },
  { name: "Rabia Anwar", title: "Skin & Beauty Therapist", tags: ["skin", "wax"], pct: 25, salary: 30000 },
  { name: "Nimra Farooq", title: "Nail & Threading Artist", tags: ["nails", "wax"], pct: 22, salary: 28000 },
];

// name, kind, sell price, cost, opening stock, reorder level, audience, restock quantity
const PRODUCTS: [string, "retail" | "salon_use", number, number, number, number, "men" | "women" | "both", number][] = [
  ["Argan Hair Oil 100ml", "retail", 1800, 1100, 14, 5, "both", 18], ["Anti-Dandruff Shampoo 400ml", "retail", 1500, 900, 14, 5, "both", 18], ["Smooth Conditioner 300ml", "retail", 1700, 1000, 12, 4, "women", 14],
  ["Beard Oil 30ml", "retail", 1200, 650, 12, 4, "men", 14], ["Styling Wax 100g", "retail", 1400, 800, 14, 5, "men", 16], ["Face Wash 150ml", "retail", 1100, 600, 12, 4, "both", 14], ["Hair Serum 50ml", "retail", 1600, 950, 10, 4, "women", 12], ["Gel Nail Polish", "retail", 900, 450, 18, 6, "women", 20],
  ["Hair Colour Tube", "salon_use", 0, 650, 40, 12, "women", 36], ["Developer 1L", "salon_use", 0, 900, 10, 3, "women", 10], ["Keratin Treatment Kit", "salon_use", 0, 9000, 5, 2, "women", 4], ["Wax Pack 500g", "salon_use", 0, 1200, 8, 3, "women", 8], ["Facial Cream Kit", "salon_use", 0, 2500, 8, 3, "both", 6], ["Disposable Gloves (box)", "salon_use", 0, 800, 8, 2, "both", 8],
];
const SLOW_RULES: [string, number[], string, string, number][] = [["Quiet-hour offer", [1, 2, 3, 4], "11:00", "14:00", 15], ["Afternoon offer", [1, 2, 3, 4], "15:00", "17:00", 10]];

export async function demoStatus(q: Queryable = pool) {
  const r = (await q.query<{ c: number; a: number; r: number; w: number; e: number; p: number }>(
    `SELECT (SELECT count(*) FROM customers WHERE email::text LIKE '%@${DEMO_DOMAIN}')::int AS c,
            (SELECT count(*) FROM appointments a JOIN customers c ON c.id = a.customer_id WHERE c.email::text LIKE '%@${DEMO_DOMAIN}')::int AS a,
            (SELECT count(*) FROM reviews WHERE display_name LIKE '% (demo)')::int AS r,
            (SELECT count(*) FROM appointments a JOIN customers c ON c.id = a.customer_id WHERE c.email::text LIKE '%@${DEMO_DOMAIN}' AND a.source = 'admin')::int AS w,
            (SELECT count(*) FROM expenses WHERE is_demo)::int AS e,
            (SELECT count(*) FROM products WHERE is_demo)::int AS p`)).rows[0];
  return { customers: r.c, appointments: r.a, reviews: r.r, walkIns: r.w, expenses: r.e, products: r.p, loaded: r.c > 0 || r.a > 0 };
}

/** Removes everything this module created and restores what it switched off. Real data is never touched. */
export async function clearDemo(q: Queryable = pool) {
  const ids = `SELECT a.id FROM appointments a JOIN customers c ON c.id = a.customer_id WHERE c.email::text LIKE '%@${DEMO_DOMAIN}'`;
  await q.query(`DELETE FROM reviews WHERE display_name LIKE '% (demo)' OR customer_id IN (SELECT id FROM customers WHERE email::text LIKE '%@${DEMO_DOMAIN}')`);
  await q.query(`DELETE FROM inventory_movements WHERE is_demo OR appointment_id IN (${ids})`);
  await q.query("DELETE FROM products WHERE is_demo");
  await q.query("DELETE FROM expenses WHERE is_demo");
  await q.query(`DELETE FROM receipts WHERE appointment_id IN (${ids})`);
  await q.query(`DELETE FROM payments WHERE appointment_id IN (${ids})`);
  await q.query(`DELETE FROM notifications WHERE appointment_id IN (${ids})`);
  await q.query(`DELETE FROM appointments WHERE id IN (${ids})`);
  await q.query(`DELETE FROM customers WHERE email::text LIKE '%@${DEMO_DOMAIN}'`);
  await q.query(`DELETE FROM contact_messages WHERE email::text LIKE '%@${DEMO_DOMAIN}'`);
  await q.query("DELETE FROM service_packages WHERE name LIKE '% (demo)'");
  await q.query("DELETE FROM slow_hour_rules WHERE is_demo");
  await q.query("DELETE FROM waitlist WHERE is_demo");
  await q.query("DELETE FROM memberships WHERE is_demo");
  await q.query("DELETE FROM membership_plans WHERE is_demo");
  await q.query("DELETE FROM vouchers WHERE code::text LIKE 'DEMO-%'");
  await q.query(`DELETE FROM staff WHERE is_demo AND bio = '${SAMPLE_BIO}'`);
  await q.query("DELETE FROM services WHERE is_demo");
  await q.query("UPDATE staff SET commission_pct = 0 WHERE is_demo");
  // bring back the placeholder women's services that were hidden while the sample menu was showing
  const hidden = (await q.query<{ value: number[] }>("SELECT value FROM settings WHERE key = 'demo.hidden_services'")).rows[0]?.value;
  if (Array.isArray(hidden) && hidden.length) await q.query("UPDATE services SET is_active = true WHERE id = ANY($1::int[])", [hidden]);
  await q.query("DELETE FROM settings WHERE key = 'demo.hidden_services'");
  await q.query(`DELETE FROM audit_log WHERE actor_id IN (SELECT id FROM users WHERE email::text = '${SYSTEM_EMAIL}')`);
  await q.query(`DELETE FROM users WHERE email::text = '${SYSTEM_EMAIL}'`);
}

interface Svc { id: number; slug: string; key: string; name: string; price: number; dur: number; aud: "men" | "women"; tag?: Tag }
type Status = "completed" | "cancelled" | "no_show" | "rejected" | "expired" | "confirmed" | "payment_submitted";
interface Cust { id: string; name: string; phone: string; email: string; completed: number; w: number; aud: "men" | "women"; join: number }

export async function loadDemo(now = new Date()) {
  return pool.tx(async (q) => {
    await clearDemo(q);
    const rand = rng(20261125);
    const pick = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];
    const cfg = await getOfferConfig(q);
    const today = localDate(now);
    const sys = (await q.query<{ id: string }>(`INSERT INTO users (email, password_hash, role, is_active) VALUES ('${SYSTEM_EMAIL}', 'x', 'admin', false) RETURNING id`)).rows[0].id;

    // ---- men's services (real) ----
    const svcs: Svc[] = (await q.query<{ id: number; slug: string; name: string; price_pkr: number; duration_min: number }>(
      `SELECT s.id, s.slug, s.name, s.price_pkr, s.duration_min FROM services s JOIN service_categories c ON c.id = s.category_id
        WHERE s.is_active AND s.online_bookable AND s.price_pkr IS NOT NULL AND c.audience = 'men' AND NOT s.is_demo ORDER BY s.id`)).rows.map((r) => ({ id: r.id, slug: r.slug, key: r.slug, name: r.name, price: r.price_pkr, dur: r.duration_min, aud: "men" }));
    if (svcs.length === 0) throw new Error("No men's bookable services to build sample data from.");

    // ---- women's sample services: hide the empty placeholders, add a realistic sample menu ----
    const ph = (await q.query<{ id: number }>("SELECT s.id FROM services s JOIN service_categories c ON c.id = s.category_id WHERE c.audience = 'women' AND s.is_placeholder AND s.is_active AND NOT s.is_demo")).rows.map((r) => r.id);
    if (ph.length) { await q.query("UPDATE services SET is_active = false WHERE id = ANY($1::int[])", [ph]); await q.query("INSERT INTO settings (key, value) VALUES ('demo.hidden_services', $1::jsonb) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(ph)]); }
    const wcat = new Map((await q.query<{ id: number; slug: string }>("SELECT id, slug FROM service_categories WHERE audience = 'women'")).rows.map((r) => [r.slug, r.id]));
    let ord = 0;
    for (const [slug, name, price, dur, , tag] of WOMEN) {
      const r = (await q.query<{ id: number }>(
        "INSERT INTO services (category_id, slug, name, price_pkr, duration_min, online_bookable, is_active, is_placeholder, price_verified, duration_is_placeholder, is_demo, sort_order) VALUES ($1,$2,$3,$4,$5,true,true,false,false,false,true,$6) RETURNING id",
        [wcat.get(CAT[tag]), `demo-${slug}`, name, price, dur, ++ord])).rows[0];
      svcs.push({ id: r.id, slug: `demo-${slug}`, key: slug, name, price, dur, aud: "women", tag });
    }
    const wgt = (s: Svc, off: number) => {
      if (s.aud === "men") return WEIGHT_M[s.slug] ?? 0.2;
      const w = WOMEN.find((x) => x[0] === s.key)![4];
      const season = BRIDAL.has(s.key) ? 1 + Math.max(0, (off + 60) / 30) * 1.5 : 1; // wedding season builds towards the end of the period
      return w * season;
    };

    // ---- staff ----
    const salonBranch = (await q.query<{ id: number }>("SELECT id FROM branches ORDER BY id LIMIT 1")).rows[0].id;
    const tagsOf = new Map<number, Tag[]>(); const pctOf = new Map<number, number>();
    for (const s of SAMPLE_STAFF) {
      const id = (await q.query<{ id: number }>("INSERT INTO staff (branch_id, display_name, title, bio, audience, is_active, is_demo, commission_pct) VALUES ($1,$2,$3,$4,'women',true,true,$5) RETURNING id", [salonBranch, s.name, `${s.title} (demo)`, SAMPLE_BIO, s.pct])).rows[0].id;
      tagsOf.set(id, s.tags); pctOf.set(id, s.pct);
      await q.query("INSERT INTO staff_schedules (staff_id, weekday, start_time, end_time) SELECT $1, d, '10:00', '22:00' FROM generate_series(0,6) d", [id]);
      await q.query("INSERT INTO staff_breaks (staff_id, weekday, start_time, end_time) SELECT $1, d, '14:00', '15:00' FROM generate_series(0,6) d", [id]);
      await q.query("INSERT INTO staff_services (staff_id, service_id) SELECT $1, s.id FROM services s JOIN service_categories c ON c.id = s.category_id WHERE s.is_demo AND c.audience = 'women' AND s.slug = ANY($2::text[])",
        [id, WOMEN.filter((w) => s.tags.includes(w[5])).map((w) => `demo-${w[0]}`)]);
    }
    // existing sample men's stylists get a commission rate so the commission report has something to show
    await q.query("UPDATE staff SET commission_pct = 25 WHERE is_demo AND bio IS DISTINCT FROM $1 AND audience IN ('men','unisex') AND commission_pct = 0", [SAMPLE_BIO]);
    await q.query("UPDATE staff SET commission_pct = 25 WHERE is_demo AND bio IS DISTINCT FROM $1 AND audience = 'women' AND commission_pct = 0", [SAMPLE_BIO]);
    const staff = (await q.query<{ id: number; name: string; aud: string; pct: number }>("SELECT id, display_name AS name, audience::text AS aud, commission_pct AS pct FROM staff WHERE is_active ORDER BY id")).rows;
    for (const s of staff) pctOf.set(s.id, s.pct);
    const canDo = new Map<number, Set<number>>();
    for (const r of (await q.query<{ staff_id: number; service_id: number }>("SELECT staff_id, service_id FROM staff_services")).rows) (canDo.get(r.staff_id) ?? canDo.set(r.staff_id, new Set()).get(r.staff_id)!).add(r.service_id);
    const bySlug = new Map(svcs.map((s) => [s.key + (s.aud === "women" ? ":w" : ""), s]));
    const mSvc = (slug: string) => bySlug.get(slug); const wSvc = (slug: string) => bySlug.get(slug + ":w");
    const pickService = (aud: "men" | "women", off: number) => { const pool2 = svcs.filter((s) => s.aud === aud); const sum = pool2.reduce((n, s) => n + wgt(s, off), 0); let x = rand() * sum; for (const s of pool2) { x -= wgt(s, off); if (x <= 0) return s; } return pool2[0]; };

    // ---- slow-hour rules (sample), switched on so the discounts below are consistent with the settings ----
    const rules = [] as { id: number; label: string; days: number[]; from: string; to: string; percent: number; serviceIds: null; minSpend: number }[];
    for (const [label, days, from, to, percent] of SLOW_RULES) {
      const id = (await q.query<{ id: number }>("INSERT INTO slow_hour_rules (label, days, from_time, to_time, percent, is_demo) VALUES ($1,$2::smallint[],$3,$4,$5,true) RETURNING id", [label, days, from, to, percent])).rows[0].id;
      rules.push({ id, label, days, from, to, percent, serviceIds: null, minSpend: 0 });
    }
    await q.query("INSERT INTO settings (key, value) VALUES ('slowhour.enabled','true') ON CONFLICT (key) DO UPDATE SET value = 'true'::jsonb");

    // ---- vouchers & package ----
    const v = async (code: string, kind: string, pct: number | null, amt: number | null, note: string) =>
      (await q.query<{ id: number }>("INSERT INTO vouchers (code, kind, percent_off, amount_off, ends_on, note) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id", [code, kind, pct, amt, addDays(today, 45), note])).rows[0].id;
    const eid = await v("DEMO-EID15", "percent", 15, null, "Demo voucher");
    await v("DEMO-GIFT1000", "gift", null, 1000, "Demo gift voucher");
    const welcome = await v("DEMO-WELCOME", "amount", null, 200, "Demo voucher");
    let pkg: { id: number; name: string; price: number; serviceIds: number[] } | null = null;
    const cut = mSvc("haircut"), beard = mSvc("french-beard");
    if (cut && beard) {
      const price = Math.max(1, Math.round((cut.price + beard.price) * 0.85 / 50) * 50);
      const id = (await q.query<{ id: number }>("INSERT INTO service_packages (name, description, price_pkr, is_active) VALUES ('Groom Set (demo)', 'Haircut and French beard together. Demo package.', $1, true) RETURNING id", [price])).rows[0].id;
      for (const s of [cut, beard]) await q.query("INSERT INTO service_package_items (package_id, service_id) VALUES ($1,$2)", [id, s.id]);
      pkg = { id, name: "Groom Set (demo)", price, serviceIds: [cut.id, beard.id] };
    }
    const mani = wSvc("manicure-w"), pedi = wSvc("pedicure-w"), spa = wSvc("hair-spa"), fac = wSvc("basic-facial"), thr = wSvc("eyebrow-threading");
    let pkgW: typeof pkg = null;
    if (mani && pedi) {
      const price = Math.round((mani.price + pedi.price) * 0.9 / 50) * 50;
      const id = (await q.query<{ id: number }>("INSERT INTO service_packages (name, description, price_pkr, is_active) VALUES ('Hands & Feet Set (demo)', 'Manicure and pedicure together. Demo package.', $1, true) RETURNING id", [price])).rows[0].id;
      for (const s of [mani, pedi]) await q.query("INSERT INTO service_package_items (package_id, service_id) VALUES ($1,$2)", [id, s.id]);
      pkgW = { id, name: "Hands & Feet Set (demo)", price, serviceIds: [mani.id, pedi.id] };
    }
    void spa; void fac; void thr;

    // ---- customers: two groups, a few regulars in each ----
    const customers: Cust[] = []; const used = new Set<string>();
    const mk = async (aud: "men" | "women", n: number) => {
      for (let i = 0; i < n; i++) {
        let name = ""; do name = `${pick(aud === "men" ? FIRST_M : FIRST_F)} ${pick(LAST)}`; while (used.has(name)); used.add(name);
        const phone = "+923000" + String(1000 + customers.length).padStart(6, "0");
        const email = `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${DEMO_DOMAIN}`;
        // the first ~55% are existing clients; the rest join gradually over the 90 days (so "new vs returning" has something to show)
        const join = i < Math.round(n * 0.55) ? -95 : -88 + Math.floor(rand() * 86);
        const id = (await q.query<{ id: string }>("INSERT INTO customers (full_name, phone, email, created_at) VALUES ($1,$2,$3,$4) RETURNING id", [name, phone, email, atLocal(addDays(today, join), "12:00").toISOString()])).rows[0].id;
        customers.push({ id, name, phone, email, completed: 0, w: join === -95 ? 1 / Math.pow(i + 1, 0.45) : 0.35, aud, join });
      }
    };
    await mk("men", 44); await mk("women", 52);

    // ---- membership plans & members, birthdays, waiting list (all demo) ----
    const planIds: { id: number; name: string; percent: number; price: number; months: number }[] = [];
    for (const [name, desc, percent, price, months] of [["Silver Club (demo)", "10% off every visit for 3 months.", 10, 2000, 3], ["Gold Club (demo)", "15% off every visit for 3 months, our best value for regulars.", 15, 3500, 3], ["Bridal Circle (demo)", "20% off all services for 6 months while you prepare for your big day.", 20, 6000, 6]] as [string, string, number, number, number][]) {
      const id = (await q.query<{ id: number }>("INSERT INTO membership_plans (name, description, percent, price_pkr, months, is_demo) VALUES ($1,$2,$3,$4,$5,true) RETURNING id", [name, desc, percent, price, months])).rows[0].id;
      planIds.push({ id, name, percent, price, months });
    }
    const memberSpan = new Map<string, { from: number; to: number; plan: (typeof planIds)[number] }>();
    const regulars = customers.filter((c) => c.join === -95).slice(0, 14);
    for (const [i, c] of regulars.entries()) {
      const plan = planIds[c.aud === "men" ? (i % 2 ? 1 : 0) : (i % 3 === 0 ? 2 : 1)];
      const from = -70 + Math.floor(rand() * 55), to = from + plan.months * 30;
      memberSpan.set(c.id, { from, to, plan });
      await q.query("INSERT INTO memberships (customer_id, plan_id, starts_on, ends_on, paid_pkr, is_demo) VALUES ($1,$2,$3::date,$4::date,$5,true)", [c.id, plan.id, addDays(today, from), addDays(today, to), plan.price]);
    }
    const memberOf = (id: string, off: number) => { const m = memberSpan.get(id); return m && off >= m.from && off <= m.to ? { percent: m.plan.percent, label: `${m.plan.name.replace(" (demo)", "")} member (${m.plan.percent}% off)` } : null; };
    for (const [i, c] of customers.entries()) {
      if (i % 3 !== 0) continue;
      const days = i % 12 === 0 ? Math.floor(rand() * 25) : Math.floor(rand() * 365); // a few in the next month, the rest spread over the year
      const d = new Date(+atLocal(addDays(today, days), "12:00")); const year = 1985 + Math.floor(rand() * 18);
      await q.query("UPDATE customers SET birthday = $2::date WHERE id = $1", [c.id, `${year}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(Math.min(28, d.getUTCDate())).padStart(2, "0")}`]);
    }
    const wsvc = svcs.filter((s) => s.aud === "women").slice(0, 6), msvc = svcs.filter((s) => s.aud === "men").slice(0, 3);
    for (const [i, w] of ([[wsvc[0], "Hira Demo", 2, "17:00", "20:00", "Hoping for an evening slot after work (demo)"], [wsvc[1], "Maryam Demo", 3, "14:00", "18:00", ""], [wsvc[2], "Anum Demo", 1, "", "", "Any time works (demo)"], [wsvc[3], "Sidra Demo", 5, "12:00", "16:00", ""], [msvc[0], "Hamza Demo", 2, "18:00", "21:00", ""], [msvc[1], "Faizan Demo", 4, "", "", "Weekend if possible (demo)"]] as any[]).entries())
      await q.query("INSERT INTO waitlist (full_name, phone, service_id, want_date, from_time, to_time, note, status, is_demo) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,true)", [w[1], "+923000" + String(900 + i).padStart(6, "0"), w[0].id, addDays(today, w[2]), w[3] || null, w[4] || null, w[5] || null, i === 3 ? "notified" : "waiting"]);
    // a handful of regulars who stopped coming ~5 weeks ago, so the win-back list has real people to message
    const lapsed = new Set(customers.filter((c) => c.join === -95 && !memberSpan.has(c.id)).slice(0, 8).map((c) => c.id));
    const pickCustomer = (aud: "men" | "women", off: number) => { const g = customers.filter((c) => c.aud === aud && c.join <= off && !(lapsed.has(c.id) && off > -38)); const wt = (c: Cust) => c.w * (c.completed === 0 && off - c.join <= 12 && c.join > -95 ? 8 : 1); const sum = g.reduce((n, c) => n + wt(c), 0); let x = rand() * sum; for (const c of g) { x -= wt(c); if (x <= 0) return c; } return g[0]; };

    const busy: { staff: number; s: number; e: number }[] = (await q.query<{ staff_id: number; s: string; e: string }>(
      "SELECT staff_id, starts_at AS s, ends_at AS e FROM appointments WHERE status IN ('held','payment_submitted','confirmed')")).rows.map((r) => ({ staff: r.staff_id, s: +new Date(r.s), e: +new Date(r.e) }));

    let refSeq = 0, nBook = 0, nReview = 0;
    const completedRows: { id: string; customerId: string; name: string; staffId: number; startsMs: number; online: boolean; aud: "men" | "women"; slugs: string[]; staffName: string }[] = [];
    const upcomingConfirmed: { id: string; startsMs: number }[] = [];
    const nowMs = +now;

    for (let off = -90; off <= 5; off++) {
      const date = addDays(today, off), wd = weekdayOf(date);
      for (const aud of ["men", "women"] as const) {
        const weekend = wd === 5 || wd === 6;
        const base = off > 0 ? 3 : aud === "men" ? (weekend ? 8 : wd === 0 ? 6 : 5) : (weekend ? 9 : wd === 0 ? 5 : 4);
        const seasonal = aud === "women" ? 1 + Math.max(0, (off + 45) / 135) * 0.5 : 1;
        const n = Math.max(1, Math.round(base * 1.55 * seasonal) + Math.floor(rand() * 3) - 1);
        const times: number[] = [];
        for (let k = 0; k < n; k++) times.push(10 * 60 + Math.floor(rand() * 45) * 15);
        times.sort((a, b) => a - b);
        for (const startMin of times) {
          const cust = pickCustomer(aud, off);
          const primary = pickService(aud, off);
          const tries: Svc[][] = [];
          const extra = (aud === "men" ? EXTRAS_M.map(mSvc) : EXTRAS_W.map(wSvc)).filter(Boolean) as Svc[];
          if (rand() < (aud === "men" ? 0.35 : 0.3)) { const e = pick(extra); if (e !== primary) tries.push([primary, e]); }
          if (aud === "men" && pkg && primary.key === "haircut" && rand() < 0.25) tries.unshift([primary, beard!]);
          if (aud === "women" && pkgW && primary.id === mani!.id && rand() < 0.35) tries.unshift([mani!, pedi!]);
          tries.push([primary]);
          let chosen: Svc[] = [], able: typeof staff = [], startsMs = 0, endsMs = 0;
          for (const t of tries) {
            const dur = t.reduce((n2, s) => n2 + s.dur, 0);
            if (startMin + dur > 22 * 60 || (startMin < 15 * 60 && startMin + dur > 14 * 60)) continue;
            const sMs = +atLocal(date, hhmmOf(startMin)), eMs = sMs + dur * 60_000;
            if (off === 0 && sMs < nowMs + 30 * 60_000) continue;
            const a = staff.filter((s) => t.every((c) => canDo.get(s.id)?.has(c.id)) && !busy.some((b) => b.staff === s.id && b.s < eMs && sMs < b.e));
            if (a.length) { chosen = t; able = a; startsMs = sMs; endsMs = eMs; break; }
          }
          if (chosen.length === 0) continue;
          const st = pick(able); busy.push({ staff: st.id, s: startsMs, e: endsMs });

          const future = startsMs > nowMs;
          const roll = rand();
          let status: Status;
          if (future) status = off <= 1 && roll < 0.12 ? "payment_submitted" : "confirmed";
          else status = roll < 0.84 ? "completed" : roll < 0.91 ? "cancelled" : roll < 0.96 ? "no_show" : roll < 0.98 ? "rejected" : "expired";
          const online = rand() < (aud === "men" ? 0.74 : 0.6);

          let loyalty: { percent: number; label: string } | null = null; let loyaltyApplied = false;
          if (online && cfg.loyaltyEnabled && cfg.loyaltyPercent > 0 && (cust.completed + 1) % cfg.loyaltyEvery === 0 && status === "completed") { loyalty = { percent: cfg.loyaltyPercent, label: `Loyalty reward: visit ${cust.completed + 1}` }; loyaltyApplied = true; }
          let voucher: { code: string; kind: "percent" | "amount" | "gift"; percent?: number; amount?: number } | null = null; let voucherId = 0;
          if (online && !loyaltyApplied) {
            const r2 = rand();
            if (r2 < 0.05) { voucher = { code: "DEMO-EID15", kind: "percent", percent: 15 }; voucherId = eid; }
            else if (r2 < 0.08) { voucher = { code: "DEMO-WELCOME", kind: "amount", amount: 200 }; voucherId = welcome; }
          }
          const bundle = aud === "men" ? pkg : pkgW;
          const usePkg = !!bundle && online && bundle.serviceIds.every((id) => chosen.some((c) => c.id === id)) && rand() < 0.7;
          const sh = online && off >= -60 ? slowHourMatch(rules, wd, startMin, chosen.map((c) => ({ id: c.id, price: c.price }))) : null;
          const p = online
            ? computePricing({ services: chosen.map((c) => ({ id: c.id, price: c.price })), pkg: usePkg ? bundle : null, defaultOffer: cfg.defaultPercent > 0 ? { percent: cfg.defaultPercent, label: cfg.defaultLabel } : null, slowHour: sh, member: memberOf(cust.id, off), loyalty, voucher, stacking: cfg.stacking, advance: cfg.advance })
            : null;
          const subtotal = chosen.reduce((n2, s) => n2 + s.price, 0);
          const lines: DiscountLine[] = p?.lines ?? [];
          const discount = p?.discount ?? 0, total = subtotal - discount;
          const advance = online ? p!.advance : (rand() < 0.4 ? 0 : Math.min(cfg.advance, total));
          if (voucher && !lines.some((l) => l.key === "voucher")) { voucher = null; voucherId = 0; }
          if (loyaltyApplied && !lines.some((l) => l.key === "loyalty")) loyaltyApplied = false;

          const created = new Date(startsMs - (online ? (1 + Math.floor(rand() * 48)) * 3_600_000 : 3_600_000));
          const appt = (await q.query<{ id: string; reference: string }>(
            `INSERT INTO appointments (branch_id, customer_id, staff_id, starts_at, ends_at, status, total_pkr, subtotal_pkr, discount_pkr, discount_lines, loyalty_applied, advance_pkr, source, notes, cancel_reason, reminder_sent_at, created_at, updated_at)
             VALUES ((SELECT branch_id FROM staff WHERE id = $2), $1, $2, $3, $4, $5::appointment_status, $6, $7, $8, $9::jsonb, $10, $11, $12, $13, $14, $15, $16, $16)
             RETURNING id, reference`,
            [cust.id, st.id, new Date(startsMs).toISOString(), new Date(endsMs).toISOString(), status, total, subtotal, discount, JSON.stringify(lines), loyaltyApplied, advance, online ? "online" : "admin",
              "Sample booking (demo)", status === "cancelled" ? "Customer asked to cancel (demo)" : null, !future && status === "completed" && rand() < 0.5 ? new Date(startsMs - 3_600_000).toISOString() : null, created.toISOString()])).rows[0];
          nBook++;
          let order = 0;
          for (const s of chosen) await q.query("INSERT INTO appointment_services (appointment_id, service_id, name_snapshot, price_pkr, duration_min, sort_order) VALUES ($1,$2,$3,$4,$5,$6)", [appt.id, s.id, s.name, s.price, s.dur, order++]);
          if (voucherId && status !== "cancelled" && status !== "rejected" && status !== "expired") await q.query("INSERT INTO voucher_redemptions (appointment_id, voucher_id, customer_id, amount_pkr) VALUES ($1,$2,$3,$4)", [appt.id, voucherId, cust.id, lines.find((l) => l.key === "voucher")!.amount]);

          const method = online ? pick(["bank_transfer", "easypaisa", "jazzcash"]) : "cash";
          const t0 = created.toISOString(), t1 = new Date(+created + 40 * 60_000).toISOString();
          const sd = new Date(startsMs);
          const advancePaid = advance > 0 && ["confirmed", "completed", "no_show", "cancelled"].includes(status);
          if (advance > 0 && status === "payment_submitted") await q.query("INSERT INTO payments (appointment_id, kind, method, amount_pkr, status, transaction_ref, submitted_at, created_at) VALUES ($1,'advance',$2::payment_method,$3,'submitted',NULL,$4,$4)", [appt.id, method, advance, t0]);
          if (advance > 0 && status === "rejected") await q.query("INSERT INTO payments (appointment_id, kind, method, amount_pkr, status, reject_reason, submitted_at, verified_by, verified_at, created_at) VALUES ($1,'advance',$2::payment_method,$3,'rejected','Amount not received (demo)',$4,$5,$6,$4)", [appt.id, method, advance, t0, sys, t1]);
          if (advancePaid) {
            const refunded = status === "cancelled" && rand() < 0.4;
            await q.query("INSERT INTO payments (appointment_id, kind, method, amount_pkr, status, transaction_ref, submitted_at, verified_by, verified_at, created_at) VALUES ($1,'advance',$2::payment_method,$3,$4::payment_status,$5,$6,$7,$8,$6)",
              [appt.id, method, advance, refunded ? "refunded" : "verified", method === "cash" ? null : `DEMO-${100000 + ++refSeq}`, t0, sys, t1]);
            if (status !== "cancelled")
              await q.query("INSERT INTO receipts (appointment_id, type, issued_at, payload) VALUES ($1,'advance',$2,$3::jsonb)", [appt.id, t1, JSON.stringify({
                reference: appt.reference, customer: cust.name, staff: st.name, services: chosen.map((s) => ({ name: s.name, price: s.price })), date: fmtDate(sd), time: fmtTime(sd),
                subtotal, discounts: lines, total, advance, remaining: total - advance, method, transactionRef: null, status: "Advance Paid" })]);
          }
          if (status === "completed") {
            const bal = total - advance; const bm = pick(["cash", "cash", "easypaisa", "jazzcash"]);
            if (bal > 0) await q.query("INSERT INTO payments (appointment_id, kind, method, amount_pkr, status, transaction_ref, submitted_at, verified_by, verified_at, created_at) VALUES ($1,'balance',$2::payment_method,$3,'verified',$4,$5,$6,$5,$5)", [appt.id, bm, bal, bm === "cash" ? null : `DEMO-${100000 + ++refSeq}`, new Date(endsMs).toISOString(), sys]);
            await q.query("INSERT INTO receipts (appointment_id, type, issued_at, payload) VALUES ($1,'final',$2,$3::jsonb)", [appt.id, new Date(endsMs).toISOString(), JSON.stringify({
              reference: appt.reference, customer: cust.name, staff: st.name, services: chosen.map((s) => ({ name: s.name, price: s.price })), date: fmtDate(sd), time: fmtTime(sd),
              subtotal, discounts: lines, total, advance, remaining: 0, balancePaid: bal, method: bal > 0 ? bm : null, transactionRef: null, status: "Paid in full" })]);
            cust.completed++;
            completedRows.push({ id: appt.id, customerId: cust.id, name: cust.name, staffId: st.id, startsMs, online, aud, slugs: chosen.map((c) => c.key), staffName: st.name });
          }
          if (future && status === "confirmed") upcomingConfirmed.push({ id: appt.id, startsMs });
        }
      }
    }

    // ---- products, stock and expenses (all derived from the completed visits above) ----
    const prod = new Map<string, { id: number; kind: string; price: number; cost: number; stock: number; reorder: number; aud: string; restock: number }>();
    const stamp = (ms: number) => new Date(ms).toISOString();
    const expenses: [string, string, string, number][] = [];  // date, category, description, amount
    const firstDay = addDays(today, -90);
    const addExpense = (date: string, cat: string, desc: string, amt: number) => { if (date >= addDays(today, -91) && date <= today && amt > 0) expenses.push([date, cat, desc, amt]); };
    const openMs = +atLocal(addDays(today, -91), "10:00");
    for (const [name, kind, price, cost, open, reorder, aud, restock] of PRODUCTS) {
      const id = (await q.query<{ id: number }>("INSERT INTO products (name, kind, price_pkr, cost_pkr, stock, reorder_level, is_demo) VALUES ($1,$2,$3,$4,0,$5,true) RETURNING id", [name, kind, price, cost, reorder])).rows[0].id;
      prod.set(name, { id, kind, price, cost, stock: open, reorder, aud, restock });
      await q.query("INSERT INTO inventory_movements (product_id, moved_at, qty, reason, note, is_demo) VALUES ($1,$2,$3,'purchase','Opening stock (sample)',true)", [id, stamp(openMs), open]);
      addExpense(addDays(today, -91), "products", `Stock purchase: ${name} ×${open}`, open * cost);
    }
    const P = (n: string) => prod.get(n)!;
    const move = async (name: string, ms: number, qty: number, reason: "sale" | "usage", apptId: string | null, staffId: number | null) => {
      const p = P(name);
      if (p.stock + qty < 0) { // buy more first
        const buy = p.restock; p.stock += buy;
        await q.query("INSERT INTO inventory_movements (product_id, moved_at, qty, reason, note, is_demo) VALUES ($1,$2,$3,'purchase','Restock (sample)',true)", [p.id, stamp(ms - 3_600_000), buy]);
        addExpense(localDate(new Date(ms - 3_600_000)), "products", `Stock purchase: ${name} ×${buy}`, buy * p.cost);
      }
      p.stock += qty;
      await q.query("INSERT INTO inventory_movements (product_id, moved_at, qty, reason, unit_price_pkr, appointment_id, staff_id, is_demo) VALUES ($1,$2,$3,$4,$5,$6,$7,true)", [p.id, stamp(ms), qty, reason, reason === "sale" ? p.price : null, apptId, staffId]);
      if (reason === "sale" && p.stock <= p.reorder && rand() < 0.35) { // top up before it runs out
        const buy = p.restock; p.stock += buy;
        await q.query("INSERT INTO inventory_movements (product_id, moved_at, qty, reason, note, is_demo) VALUES ($1,$2,$3,'purchase','Restock (sample)',true)", [p.id, stamp(ms + 2 * 3_600_000), buy]);
        addExpense(localDate(new Date(ms + 2 * 3_600_000)), "products", `Stock purchase: ${name} ×${buy}`, buy * p.cost);
      }
    };
    const USE: [RegExp, string, number, number][] = [
      [/colour|highlights|balayage|root-touch/, "Hair Colour Tube", 2, 1], [/colour|highlights|balayage|root-touch/, "Developer 1L", 1, 0.5], [/keratin|rebonding/, "Keratin Treatment Kit", 1, 1],
      [/facial|cleanup|bleach/, "Facial Cream Kit", 1, 0.25], [/wax/, "Wax Pack 500g", 1, 0.2],
    ];
    const retailFor = (aud: "men" | "women") => [...prod.entries()].filter(([, p]) => p.kind === "retail" && (p.aud === aud || p.aud === "both")).map(([n]) => n);
    for (const r of [...completedRows].sort((a, b) => a.startsMs - b.startsMs)) {
      const at = r.startsMs + 30 * 60_000;
      for (const [re, name, qty, prob] of USE) if (r.slugs.some((s) => re.test(s)) && rand() < prob) await move(name, at, -qty, "usage", r.id, r.staffId);
      if (rand() < 0.08) await move("Disposable Gloves (box)", at, -1, "usage", r.id, r.staffId);
      if (rand() < 0.2) await move(pick(retailFor(r.aud)), at + 60_000, -(rand() < 0.12 ? 2 : 1), "sale", r.id, r.staffId);
    }
    for (const p of prod.values()) await q.query("UPDATE products SET stock = $2 WHERE id = $1", [p.id, p.stock]);

    // rent, salaries, bills, marketing, upkeep
    const months = new Set<string>(); for (let d = -92; d <= 0; d++) months.add(addDays(today, d).slice(0, 7));
    for (const m of months) {
      addExpense(`${m}-01`, "rent", "Monthly shop rent", 85000);
      for (const s of SAMPLE_STAFF) addExpense(`${m}-01`, "salaries", `Base salary: ${s.name}`, s.salary);
      addExpense(`${m}-05`, "utilities", "Internet & phone", 6500); addExpense(`${m}-10`, "utilities", "Electricity bill", 38000 + Math.floor(rand() * 9000)); addExpense(`${m}-12`, "utilities", "Gas & water", 14000 + Math.floor(rand() * 3000));
    }
    for (let d = -90; d <= 0; d++) { const day = addDays(today, d); if (weekdayOf(day) === 1) addExpense(day, "marketing", "Instagram & Facebook ads", 5000 + Math.floor(rand() * 2000)); }
    addExpense(addDays(today, -62), "maintenance", "AC servicing", 9000); addExpense(addDays(today, -31), "maintenance", "Styling chair repair", 12500); addExpense(addDays(today, -14), "other", "Staff tea, snacks & cleaning supplies", 6200);
    for (const [date, cat, desc, amt] of expenses) await q.query("INSERT INTO expenses (spent_on, category, description, amount_pkr, is_demo) VALUES ($1,$2,$3,$4,true)", [date, cat, desc, amt]);
    void firstDay; void pctOf;

    // ---- reviews, requests, messages ----
    for (const r of completedRows) {
      if (!r.online || r.startsMs < nowMs - 60 * 86_400_000 || rand() > 0.3) continue;
      const x = rand(); const rating = x < 0.55 ? 5 : x < 0.85 ? 4 : x < 0.95 ? 3 : x < 0.98 ? 2 : 1;
      const comment = rating >= 4 ? pick(r.aud === "men" ? GOOD_M : GOOD_F) : rating === 3 ? pick(OKAY) : pick(BAD);
      await q.query("INSERT INTO reviews (appointment_id, customer_id, staff_id, display_name, rating, comment, source, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,'online',$7,$8)",
        [r.id, r.customerId, r.staffId, `${r.name.split(" ")[0]} (demo)`, rating, comment, rand() < 0.8 ? "approved" : "pending", new Date(r.startsMs + 86_400_000).toISOString()]);
      nReview++;
    }
    const later = upcomingConfirmed.filter((u) => u.startsMs > nowMs + 48 * 3_600_000);
    if (later[0]) await q.query("INSERT INTO reschedule_requests (appointment_id, kind, note) VALUES ($1,'cancel','Travelling that day (demo)')", [later[0].id]);
    if (later[1]) await q.query("INSERT INTO reschedule_requests (appointment_id, kind, requested_start, note) VALUES ($1,'reschedule',$2,'Could we go one day later? (demo)')", [later[1].id, new Date(later[1].startsMs + 86_400_000).toISOString()]);
    for (const [name, msg] of [["Ahsan Demo", "Do you offer wedding grooming packages? (demo)"], ["Sana Demo", "Do you do bridal trials before the wedding? (demo)"], ["Bilal Demo", "Is parking available near the salon? (demo)"]])
      await q.query("INSERT INTO contact_messages (full_name, email, message) VALUES ($1,$2,$3)", [name, `${name.split(" ")[0].toLowerCase()}@${DEMO_DOMAIN}`, msg]);
    await q.query("INSERT INTO audit_log (actor_id, action, entity, entity_id, diff) VALUES ($1,'demo.load','demo','data',$2::jsonb)", [sys, JSON.stringify({ bookings: nBook, reviews: nReview })]);
    return { customers: customers.length, appointments: nBook, reviews: nReview };
  });
}
