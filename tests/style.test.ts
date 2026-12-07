import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { classify, combine, isFrontal, measure, SHAPES, SHAPE_INFO, type Pt } from "../lib/faceshape";
import { recommend, STYLES, type BeardPref, type HairType } from "../lib/styles";
import { pool } from "../lib/db";

/** Synthetic 68-point face. cheek=100 wide; other proportions set by the arguments. */
function face(o: { length: number; jaw: number; brow: number; chin: number; turn?: number; tilt?: number }): Pt[] {
  const P: Pt[] = Array.from({ length: 68 }, () => ({ x: 0, y: 0 }));
  const cx = 50, turn = o.turn ?? 0;
  P[0] = { x: 0, y: 40 }; P[16] = { x: 100, y: 40 };
  P[4] = { x: cx - (o.jaw * 100) / 2, y: 80 }; P[12] = { x: cx + (o.jaw * 100) / 2, y: 80 };
  const jawW = o.jaw * 100;
  P[6] = { x: cx - (o.chin * jawW) / 2, y: 95 }; P[10] = { x: cx + (o.chin * jawW) / 2, y: 95 };
  P[17] = { x: cx - (o.brow * 100) / 2, y: 20 }; P[26] = { x: cx + (o.brow * 100) / 2, y: 20 };
  P[19] = { x: 35, y: 20 }; P[24] = { x: 65, y: 20 };
  P[36] = { x: 30, y: 30 }; P[45] = { x: 70, y: 30 };
  P[30] = { x: cx + turn, y: 55 };
  const browToChin = (o.length * 100) / 1.3; P[8] = { x: cx, y: 20 + browToChin };
  const t = o.tilt ?? 0;
  if (!t) return P;
  const c = Math.cos(t), s = Math.sin(t);
  return P.map((p) => ({ x: p.x * c - p.y * s + 300, y: p.x * s + p.y * c + 200 }));
}
const SHAPE_FACES = {
  oblong: { length: 1.6, jaw: 0.8, brow: 0.88, chin: 0.6 },
  heart: { length: 1.4, jaw: 0.7, brow: 0.96, chin: 0.45 },
  diamond: { length: 1.4, jaw: 0.7, brow: 0.8, chin: 0.45 },
  square: { length: 1.35, jaw: 0.9, brow: 0.9, chin: 0.7 },
  round: { length: 1.2, jaw: 0.85, brow: 0.9, chin: 0.5 },
  oval: { length: 1.4, jaw: 0.78, brow: 0.88, chin: 0.5 },
} as const;

describe("face shape", () => {
  for (const [shape, f] of Object.entries(SHAPE_FACES)) test(`classifies a ${shape} face`, () => assert.equal(classify(measure(face(f))), shape));
  test("measure ignores head tilt", () => {
    const a = measure(face(SHAPE_FACES.square)), b = measure(face({ ...SHAPE_FACES.square, tilt: 0.3 }));
    for (const k of ["length", "jaw", "brow", "chin"] as const) assert.ok(Math.abs(a[k] - b[k]) < 0.01, k);
  });
  test("frontal vs turned", () => {
    assert.equal(isFrontal(measure(face({ ...SHAPE_FACES.oval, turn: 0 }))), true);
    assert.equal(isFrontal(measure(face({ ...SHAPE_FACES.oval, turn: 25 }))), false);
  });
  test("rejects bad landmark input", () => {
    assert.throws(() => measure([]));
    assert.throws(() => measure(face(SHAPE_FACES.oval).map((p, i) => (i === 3 ? { x: NaN, y: 0 } : p))));
    assert.throws(() => combine([]));
  });
  test("combine takes the median so one odd photo does not decide", () => {
    const ok = measure(face(SHAPE_FACES.oval)), odd = measure(face(SHAPE_FACES.oblong));
    assert.equal(classify(combine([ok, odd, ok])), "oval");
  });
  test("every shape has a name and blurb", () => { for (const s of SHAPES) assert.ok(SHAPE_INFO[s].name && SHAPE_INFO[s].blurb); });
});

describe("style recommendations", () => {
  const hairs: HairType[] = ["straight", "wavy", "curly"], prefs: BeardPref[] = ["clean", "stubble", "beard", "any"];
  test("every shape × hair × beard combination returns suggestions", () => {
    for (const s of SHAPES) for (const h of hairs) for (const p of prefs) {
      const r = recommend(s, h, p);
      assert.ok(r.hair.length >= 1, `${s}/${h} hair`); assert.ok(r.beards.length >= 1, `${s}/${p} beard`);
      assert.ok(r.hair.length <= 4 && r.beards.length <= 3);
      for (const x of [...r.hair, ...r.beards]) assert.ok(x.why.length > 5);
    }
  });
  test("results respect hair type and beard preference", () => {
    for (const x of recommend("oval", "curly", "clean").hair) assert.ok(x.style.hairTypes!.includes("curly"));
    for (const x of recommend("oval", "straight", "stubble").beards) assert.ok(x.style.prefs!.includes("stubble"));
  });
  test("style ids are unique and every style maps to a real service", async () => {
    assert.equal(new Set(STYLES.map((s) => s.id)).size, STYLES.length);
    const { rows } = await pool.query<{ slug: string }>("SELECT slug FROM services WHERE is_active AND online_bookable AND price_pkr IS NOT NULL");
    const have = new Set(rows.map((r) => r.slug));
    for (const s of STYLES) assert.ok(have.has(s.service), `${s.id} -> ${s.service}`);
  });
});
