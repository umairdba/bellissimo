import type { StyleDef } from "./styles";

/** Prompt for the image-edit model. Keeps identity, background and lighting; changes only the hair or beard. */
export function tryOnPrompt(s: StyleDef): string {
  const what = s.kind === "hair"
    ? `Change ONLY the hairstyle to: ${s.name} (${s.look}).`
    : `Change ONLY the facial hair to: ${s.name} (${s.look}).`;
  return `Edit this photo of a man for a barber shop style preview. ${what} Keep the same person, face, skin tone, expression, clothing, pose, background and lighting exactly as they are. The result must look like a natural, realistic photograph with believable hair texture and a clean professional cut. Do not add text, logos or other changes.`;
}

export type Provider = "openai" | "gemini" | "mock" | "off";
export function provider(env = process.env): Provider {
  const p = (env.TRYON_PROVIDER || "").toLowerCase();
  if (p === "mock") return "mock";
  if (p === "openai" && env.OPENAI_API_KEY) return "openai";
  if (p === "gemini" && env.GEMINI_API_KEY) return "gemini";
  return "off";
}

const TIMEOUT = 90_000;

/** Returns a data: URL of the edited image. */
export async function generate(prov: Provider, photo: Buffer, mime: string, prompt: string, env = process.env): Promise<string> {
  if (prov === "mock") return `data:${mime};base64,${photo.toString("base64")}`;
  const signal = AbortSignal.timeout(TIMEOUT);
  if (prov === "openai") {
    const fd = new FormData();
    fd.append("model", env.OPENAI_IMAGE_MODEL || "gpt-image-1");
    fd.append("prompt", prompt); fd.append("size", "1024x1024"); fd.append("n", "1");
    fd.append("image", new Blob([new Uint8Array(photo)], { type: mime }), "photo.jpg");
    const r = await fetch("https://api.openai.com/v1/images/edits", { method: "POST", headers: { Authorization: `Bearer ${env.OPENAI_API_KEY}` }, body: fd, signal });
    if (!r.ok) throw new Error(`openai ${r.status}: ${(await r.text()).slice(0, 400)}`);
    const j = await r.json() as { data?: { b64_json?: string }[] };
    const b = j.data?.[0]?.b64_json; if (!b) throw new Error("no image");
    return `data:image/png;base64,${b}`;
  }
  if (prov === "gemini") {
    const model = env.GEMINI_IMAGE_MODEL || "gemini-2.5-flash-image";
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST", headers: { "x-goog-api-key": env.GEMINI_API_KEY!, "content-type": "application/json" }, signal,
      body: JSON.stringify({ contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: photo.toString("base64") } }] }] }),
    });
    if (!r.ok) throw new Error(`gemini ${r.status}: ${(await r.text()).slice(0, 400)}`);
    const j = await r.json() as { candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string }; inline_data?: { mime_type?: string; data?: string } }[] } }[] };
    for (const p of j.candidates?.[0]?.content?.parts ?? []) {
      const d = p.inlineData ?? (p.inline_data ? { mimeType: p.inline_data.mime_type, data: p.inline_data.data } : undefined);
      if (d?.data) return `data:${d.mimeType || "image/png"};base64,${d.data}`;
    }
    throw new Error("no image");
  }
  throw new Error("off");
}

/** Simple per-IP limiter (in memory): max `n` requests per `ms`. */
const hits = new Map<string, number[]>();
export function limited(key: string, n = 6, ms = 3_600_000, now = Date.now()): boolean {
  const a = (hits.get(key) ?? []).filter((t) => now - t < ms);
  if (a.length >= n) { hits.set(key, a); return true; }
  a.push(now); hits.set(key, a); return false;
}
