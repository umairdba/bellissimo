import { pool } from "../db";
import { BookingError } from "../errors";
import { audit, bool, friendly, int, slugify, text } from "./common";

export interface ServiceInput {
  categoryId: unknown; name: unknown; description?: unknown; price?: unknown; duration: unknown;
  bookable?: unknown; active?: unknown; priceVerified?: unknown; durationConfirmed?: unknown; placeholder?: unknown; sortOrder?: unknown;
  staffIds?: unknown[];
}

/** Create (id = null) or update a service. Pricing rules are enforced here AND by database constraints. */
export async function saveService(adminId: string, id: number | null, f: ServiceInput): Promise<number> {
  const name = text(f.name, 120);
  if (name.length < 2) throw new BookingError("Please enter the service name.");
  const categoryId = int(f.categoryId, "Category", 1, 2_147_483_647);
  const priceRaw = String(f.price ?? "").trim();
  const price = priceRaw === "" ? null : int(priceRaw, "Price", 0, 1_000_000);
  const duration = int(f.duration, "Duration (minutes)", 5, 600);
  const bookable = bool(f.bookable), active = f.active === undefined ? true : bool(f.active);
  let priceVerified = bool(f.priceVerified);
  if (price === null) priceVerified = false;
  if (bookable && (price === null || price <= 0)) throw new BookingError("A service must have a price above zero before it can be booked online.");
  const sort = f.sortOrder === undefined || String(f.sortOrder).trim() === "" ? 0 : int(f.sortOrder, "Display order", 0, 100_000);
  const staffIds = [...new Set((f.staffIds ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))];
  try {
    return await pool.tx(async (q) => {
      if (!(await q.query("SELECT 1 FROM service_categories WHERE id = $1", [categoryId])).rows[0]) throw new BookingError("Please choose a category.");
      let sid = id;
      const vals = [categoryId, name, text(f.description, 500) || null, price, duration, bookable, active, priceVerified, !bool(f.durationConfirmed), bool(f.placeholder), sort];
      if (id === null) {
        let slug = slugify(name); const base = slug; let n = 2;
        while ((await q.query("SELECT 1 FROM services WHERE slug = $1", [slug])).rows[0]) slug = `${base}-${n++}`;
        sid = (await q.query<{ id: number }>(
          `INSERT INTO services (category_id, name, description, price_pkr, duration_min, online_bookable, is_active, price_verified, duration_is_placeholder, is_placeholder, sort_order, slug)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id`, [...vals, slug])).rows[0].id;
      } else {
        const r = await q.query(
          `UPDATE services SET category_id=$1, name=$2, description=$3, price_pkr=$4, duration_min=$5, online_bookable=$6, is_active=$7, price_verified=$8,
                  duration_is_placeholder=$9, is_placeholder=$10, sort_order=$11 WHERE id = $12`, [...vals, id]);
        if (!(r as any).rowCount && !(await q.query("SELECT 1 FROM services WHERE id = $1", [id])).rows[0]) throw new BookingError("Service not found.");
      }
      if (f.staffIds !== undefined) {
        await q.query("DELETE FROM staff_services WHERE service_id = $1", [sid]);
        for (const s of staffIds) await q.query("INSERT INTO staff_services (staff_id, service_id) SELECT id, $2 FROM staff WHERE id = $1 ON CONFLICT DO NOTHING", [s, sid]);
      }
      await audit(q, adminId, id === null ? "service.create" : "service.update", "service", sid!, { name, price, duration, bookable, active, priceVerified, staff: f.staffIds === undefined ? undefined : staffIds });
      return sid!;
    });
  } catch (e) { friendly(e); }
}

export async function saveCategory(adminId: string, id: number | null, f: { audience: unknown; name: unknown; sortOrder?: unknown; active?: unknown }) {
  const name = text(f.name, 80);
  if (name.length < 2) throw new BookingError("Please enter the category name.");
  const audience = String(f.audience);
  if (!["men", "women", "unisex"].includes(audience)) throw new BookingError("Please choose men, women or unisex.");
  const sort = f.sortOrder === undefined || String(f.sortOrder).trim() === "" ? 0 : int(f.sortOrder, "Display order", 0, 100_000);
  const active = f.active === undefined ? true : bool(f.active);
  try {
    return await pool.tx(async (q) => {
      let cid = id;
      if (id === null) {
        let slug = slugify(name); const base = slug; let n = 2;
        while ((await q.query("SELECT 1 FROM service_categories WHERE audience = $1::audience AND slug = $2", [audience, slug])).rows[0]) slug = `${base}-${n++}`;
        cid = (await q.query<{ id: number }>("INSERT INTO service_categories (audience, slug, name, sort_order, is_active) VALUES ($1::audience,$2,$3,$4,$5) RETURNING id", [audience, slug, name, sort, active])).rows[0].id;
      } else {
        await q.query("UPDATE service_categories SET audience = $1::audience, name = $2, sort_order = $3, is_active = $4 WHERE id = $5", [audience, name, sort, active, id]);
      }
      await audit(q, adminId, id === null ? "category.create" : "category.update", "category", cid!, { name, audience, active });
      return cid!;
    });
  } catch (e) { friendly(e); }
}

export async function listServicesAdmin() {
  const [cats, svc, ss, staff] = await Promise.all([
    pool.query<{ id: number; audience: string; name: string; sort_order: number; is_active: boolean }>("SELECT id, audience, name, sort_order, is_active FROM service_categories ORDER BY audience, sort_order, id"),
    pool.query<any>("SELECT * FROM services ORDER BY category_id, sort_order, id"),
    pool.query<{ staff_id: number; service_id: number }>("SELECT staff_id, service_id FROM staff_services"),
    pool.query<{ id: number; display_name: string; is_active: boolean }>("SELECT id, display_name, is_active FROM staff ORDER BY id"),
  ]);
  return { cats: cats.rows, services: svc.rows, assignments: ss.rows, staff: staff.rows };
}
