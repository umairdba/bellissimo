import { pool } from "./db";
import type { Audience, ServiceCategory } from "./types";

interface Row {
  cat_id: number; cat_slug: string; cat_name: string; audience: Audience;
  id: number; slug: string; name: string; description: string | null;
  price_pkr: number | null; duration_min: number; duration_is_placeholder: boolean;
  is_placeholder: boolean; price_verified: boolean; online_bookable: boolean;
}

/** Active services grouped by category, in display order. */
export async function getCatalog(audience: Audience): Promise<ServiceCategory[]> {
  const { rows } = await pool.query<Row>(
    `SELECT c.id AS cat_id, c.slug AS cat_slug, c.name AS cat_name, c.audience,
            s.id, s.slug, s.name, s.description, s.price_pkr, s.duration_min,
            s.duration_is_placeholder, s.is_placeholder, s.price_verified, s.online_bookable
       FROM service_categories c
       JOIN services s ON s.category_id = c.id AND s.is_active
      WHERE c.is_active AND c.audience = $1
      ORDER BY c.sort_order, s.sort_order, s.id`,
    [audience],
  );
  const map = new Map<number, ServiceCategory>();
  for (const r of rows) {
    let cat = map.get(r.cat_id);
    if (!cat) {
      cat = { id: r.cat_id, slug: r.cat_slug, name: r.cat_name, audience: r.audience, services: [] };
      map.set(r.cat_id, cat);
    }
    cat.services.push({
      id: r.id, slug: r.slug, name: r.name, description: r.description,
      pricePkr: r.price_pkr, durationMin: r.duration_min,
      durationIsPlaceholder: r.duration_is_placeholder, isPlaceholder: r.is_placeholder,
      priceVerified: r.price_verified, onlineBookable: r.online_bookable,
    });
  }
  return [...map.values()];
}

/** A few signature men's services for the home page (verified prices only). */
export async function getPopular(slugs: string[]) {
  const { rows } = await pool.query<{ slug: string; name: string; price_pkr: number; duration_min: number }>(
    `SELECT slug, name, price_pkr, duration_min FROM services
      WHERE slug = ANY($1) AND is_active AND price_verified`,
    [slugs],
  );
  return slugs.map((s) => rows.find((r) => r.slug === s)).filter((r): r is NonNullable<typeof r> => !!r);
}
