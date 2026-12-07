import { test, describe, before } from "node:test";
import assert from "node:assert/strict";
import { limited, provider, tryOnPrompt, generate } from "../lib/tryon";
import { STYLES } from "../lib/styles";
import { GET, POST } from "../app/api/tryon/route";
import { pool } from "../lib/db";
import { saveFeatures, getFeatures } from "../lib/admin/features";
const setToggle = async (on: boolean) => { const f = await getFeatures(); await saveFeatures("00000000-0000-0000-0000-0000000000aa", { tryon: on, slowHour: f.slowHour, slowHourShow: f.slowHourShow }); };

const form = (o: Record<string, string | Blob>) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) { if (typeof v === "string") f.append(k, v); else f.append(k, v, "p.jpg"); } return f; };
const jpg = () => new Blob([new Uint8Array([255, 216, 255, 224, 1, 2, 3])], { type: "image/jpeg" });
const post = (f: FormData, ip = "1.1.1.1") => POST(new Request("http://x/api/tryon", { method: "POST", body: f, headers: { "x-forwarded-for": ip } }));

const A = "00000000-0000-0000-0000-0000000000aa";
describe("try-on", () => {
  before(async () => { await pool.query("INSERT INTO users (id, email, password_hash, role) VALUES ($1,'qa-admin@test','x','admin') ON CONFLICT DO NOTHING", [A]); });
  test("provider is off without keys and on only when configured", () => {
    assert.equal(provider({} as any), "off");
    assert.equal(provider({ TRYON_PROVIDER: "openai" } as any), "off");
    assert.equal(provider({ TRYON_PROVIDER: "openai", OPENAI_API_KEY: "k" } as any), "openai");
    assert.equal(provider({ TRYON_PROVIDER: "gemini", GEMINI_API_KEY: "k" } as any), "gemini");
    assert.equal(provider({ TRYON_PROVIDER: "mock" } as any), "mock");
  });
  test("prompt changes only the chosen style and keeps the person", () => {
    const h = tryOnPrompt(STYLES.find((s) => s.kind === "hair")!), b = tryOnPrompt(STYLES.find((s) => s.kind === "beard")!);
    assert.match(h, /ONLY the hairstyle/); assert.match(b, /ONLY the facial hair/); assert.match(h, /same person/);
  });
  test("route is disabled by default", async () => {
    delete process.env.TRYON_PROVIDER;
    assert.equal((await (await GET()).json()).enabled, false);
    assert.equal((await post(form({ photo: jpg(), style: STYLES[0].id, consent: "yes" }))).status, 503);
  });
  test("owner switch: off by default, and off means off even with a provider configured", async () => {
    process.env.TRYON_PROVIDER = "mock";
    assert.equal((await getFeatures()).tryon, false);
    assert.equal((await (await GET()).json()).enabled, false);
    assert.equal((await post(form({ photo: jpg(), style: STYLES[0].id, consent: "yes" }), "7.7.7.7")).status, 503);
    await setToggle(true); assert.equal((await (await GET()).json()).enabled, true); await setToggle(false);
    assert.equal((await (await GET()).json()).enabled, false);
  });
  test("route validates consent, style and file, then returns an image (mock)", async () => {
    process.env.TRYON_PROVIDER = "mock"; await setToggle(true);
    assert.equal((await post(form({ photo: jpg(), style: STYLES[0].id }), "2.2.2.2")).status, 400);
    assert.equal((await post(form({ photo: jpg(), style: "nope", consent: "yes" }), "2.2.2.2")).status, 400);
    assert.equal((await post(form({ photo: new Blob(["hi"], { type: "text/plain" }), style: STYLES[0].id, consent: "yes" }), "2.2.2.2")).status, 400);
    assert.equal((await post(form({ photo: new Blob([new Uint8Array(5 * 1024 * 1024)], { type: "image/jpeg" }), style: STYLES[0].id, consent: "yes" }), "2.2.2.2")).status, 400);
    const r = await post(form({ photo: jpg(), style: STYLES[0].id, consent: "yes" }), "3.3.3.3");
    assert.equal(r.status, 200); assert.match((await r.json()).image, /^data:image\/jpeg;base64,/);
    assert.equal(r.headers.get("cache-control"), "no-store");
  });
  test("per-IP limit", async () => {
    process.env.TRYON_PROVIDER = "mock";
    let last = 200; for (let i = 0; i < 8; i++) last = (await post(form({ photo: jpg(), style: STYLES[0].id, consent: "yes" }), "9.9.9.9")).status;
    assert.equal(last, 429);
    assert.equal(limited("k", 1, 1000, 0), false); assert.equal(limited("k", 1, 1000, 10), true); assert.equal(limited("k", 1, 1000, 5000), false);
  });
  test("openai/gemini adapters parse responses and surface failures", async () => {
    const real = globalThis.fetch;
    try {
      globalThis.fetch = (async () => new Response(JSON.stringify({ data: [{ b64_json: "QUJD" }] }))) as any;
      assert.equal(await generate("openai", Buffer.from("x"), "image/jpeg", "p", { OPENAI_API_KEY: "k" } as any), "data:image/png;base64,QUJD");
      globalThis.fetch = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "hi" }, { inlineData: { mimeType: "image/png", data: "QUJD" } }] } }] }))) as any;
      assert.equal(await generate("gemini", Buffer.from("x"), "image/jpeg", "p", { GEMINI_API_KEY: "k" } as any), "data:image/png;base64,QUJD");
      globalThis.fetch = (async () => new Response("no", { status: 500 })) as any;
      await assert.rejects(generate("openai", Buffer.from("x"), "image/jpeg", "p", { OPENAI_API_KEY: "k" } as any));
    } finally { globalThis.fetch = real; }
  });
});
