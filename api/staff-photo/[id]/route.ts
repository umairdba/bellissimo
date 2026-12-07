import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const id = Number((await ctx.params).id);
  if (!Number.isInteger(id) || id < 1) return new Response("Not found", { status: 404 });
  const r = await pool.query<{ data: Buffer | Uint8Array; mime: string }>("SELECT p.data, p.mime FROM staff_photos p JOIN staff s ON s.id = p.staff_id WHERE p.staff_id = $1", [id]);
  const row = r.rows[0];
  if (!row) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(row.data), { headers: { "Content-Type": row.mime, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" } });
}
