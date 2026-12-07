import { NextResponse } from "next/server";
import { getAdmin } from "@/lib/auth";
import { buildBackup } from "@/lib/admin/backup";

export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await getAdmin();
  if (!admin) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  if (admin.role !== "admin") return NextResponse.json({ error: "Only the owner can download a backup" }, { status: 403 });
  const b = await buildBackup();
  return new NextResponse(JSON.stringify(b), { headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="bellissimo-backup-${b.exportedOn}.json"`, "Cache-Control": "no-store" } });
}
