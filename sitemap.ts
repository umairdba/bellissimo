import type { MetadataRoute } from "next";
import { pool } from "@/lib/db";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = await getSiteUrl();
  const staff = (await pool.query<{ slug: string }>("SELECT slug::text AS slug FROM staff WHERE is_active")).rows;
  const fixed = ["", "/about", "/services/men", "/services/women", "/bridal", "/packages", "/stylists", "/reviews", "/gallery", "/contact", "/book"];
  return [...fixed.map((p) => ({ url: `${base}${p}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : p === "/book" ? 0.9 : 0.7 })),
    ...staff.map((s) => ({ url: `${base}/stylists/${s.slug}`, changeFrequency: "monthly" as const, priority: 0.5 }))];
}
