import { NextResponse } from "next/server";
import { generate, limited, provider, tryOnPrompt } from "@/lib/tryon";
import { STYLES } from "@/lib/styles";
import { tryOnEnabled } from "@/lib/admin/features";

export const runtime = "nodejs";
export const maxDuration = 120;
const MAX = 4 * 1024 * 1024;
const OK = new Set(["image/jpeg", "image/png", "image/webp"]);
const nostore = { "Cache-Control": "no-store" };

export async function GET() { return NextResponse.json({ enabled: (await tryOnEnabled()) && provider() !== "off" }, { headers: nostore }); }

export async function POST(req: Request) {
  const prov = provider();
  if (!(await tryOnEnabled()) || prov === "off") return NextResponse.json({ error: "The photo preview isn't switched on yet." }, { status: 503, headers: nostore });
  const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
  if (limited(ip)) return NextResponse.json({ error: "You've reached the preview limit for now. Please try again in an hour." }, { status: 429, headers: nostore });
  let fd: FormData; try { fd = await req.formData(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400, headers: nostore }); }
  const file = fd.get("photo"), style = STYLES.find((s) => s.id === fd.get("style"));
  if (fd.get("consent") !== "yes") return NextResponse.json({ error: "Please agree to send your photo for the preview." }, { status: 400, headers: nostore });
  if (!style) return NextResponse.json({ error: "Unknown style." }, { status: 400, headers: nostore });
  if (!(file instanceof File) || !OK.has(file.type) || file.size < 1 || file.size > MAX) return NextResponse.json({ error: "Please use a JPG, PNG or WebP photo under 4 MB." }, { status: 400, headers: nostore });
  try {
    const image = await generate(prov, Buffer.from(await file.arrayBuffer()), file.type, tryOnPrompt(style));
    return NextResponse.json({ image }, { headers: nostore });
  } catch (e) {
    console.error("[tryon] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "We couldn't make that preview. Please try again in a moment." }, { status: 502, headers: nostore });
  }
}
