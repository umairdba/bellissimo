/**
 * Face-shape estimate from the 68 standard face landmarks (the iBUG layout used by face-api).
 * Pure maths, no browser APIs, so it is unit-tested. It is an ESTIMATE: the customer can always
 * correct the shape by hand on the results screen.
 */
export interface Pt { x: number; y: number }
export type Shape = "oval" | "round" | "square" | "oblong" | "heart" | "diamond";
export const SHAPES: Shape[] = ["oval", "round", "square", "oblong", "heart", "diamond"];

export interface Measure {
  /** estimated face length (brow-to-chin plus forehead) divided by cheekbone width */
  length: number;
  /** jaw width (at the corners) divided by cheekbone width */
  jaw: number;
  /** width at the brows divided by cheekbone width */
  brow: number;
  /** chin width divided by jaw width: flat chin high, pointed chin low */
  chin: number;
  /** 0 = facing the camera; positive/negative = turned left/right */
  yaw: number;
}

const d = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Levels the head (rotates so the eyes are horizontal), then measures proportions. */
export function measure(points: Pt[]): Measure {
  if (!Array.isArray(points) || points.length !== 68 || points.some((p) => !Number.isFinite(p?.x) || !Number.isFinite(p?.y))) throw new Error("Expected 68 landmarks");
  const a = Math.atan2(points[45].y - points[36].y, points[45].x - points[36].x);
  const c = Math.cos(-a), s = Math.sin(-a);
  const p = points.map((q) => ({ x: q.x * c - q.y * s, y: q.x * s + q.y * c }));
  const cheek = d(p[0], p[16]);
  if (cheek < 1) throw new Error("Face too small");
  const browMid = { x: (p[19].x + p[24].x) / 2, y: (p[19].y + p[24].y) / 2 };
  const jaw = d(p[4], p[12]);
  const left = d(p[30], p[0]), right = d(p[30], p[16]);
  return {
    length: (d(p[8], browMid) * 1.3) / cheek,
    jaw: jaw / cheek,
    brow: d(p[17], p[26]) / cheek,
    chin: d(p[6], p[10]) / jaw,
    yaw: (left - right) / (left + right),
  };
}

/** A photo is usable for measuring when the head is close to straight on. */
export const isFrontal = (m: Measure) => Math.abs(m.yaw) <= 0.14;

/** Median of several photos, so one odd photo does not decide the result. */
export function combine(ms: Measure[]): Measure {
  if (ms.length === 0) throw new Error("No measurements");
  const med = (k: keyof Measure) => { const v = ms.map((m) => m[k]).sort((x, y) => x - y); const h = v.length >> 1; return v.length % 2 ? v[h] : (v[h - 1] + v[h]) / 2; };
  return { length: med("length"), jaw: med("jaw"), brow: med("brow"), chin: med("chin"), yaw: med("yaw") };
}

export function classify(m: Measure): Shape {
  if (m.length >= 1.5) return "oblong";
  if (m.brow >= 0.93 && m.jaw <= 0.8 && m.chin < 0.55) return "heart";
  if (m.brow <= 0.84 && m.jaw <= 0.8 && m.chin < 0.55) return "diamond";
  if (m.chin >= 0.6 && m.jaw >= 0.82) return "square";
  if (m.length < 1.3) return "round";
  return "oval";
}

export const SHAPE_INFO: Record<Shape, { name: string; blurb: string }> = {
  oval: { name: "Oval", blurb: "Balanced proportions, a little longer than wide with a softly rounded jaw. Almost every style works, so choose by the look you like." },
  round: { name: "Round", blurb: "Width and length are close, with soft cheeks and a rounded jaw. Styles that add height on top and keep the sides tidy make the face look longer and sharper." },
  square: { name: "Square", blurb: "A strong, level jaw and a wide forehead. You can wear it sharp, or soften it with texture on top and a little length." },
  oblong: { name: "Oblong", blurb: "Longer than wide with a straight cheek line. Keep height modest and add width at the sides, with a fringe or a fuller beard to balance." },
  heart: { name: "Heart", blurb: "A wider forehead narrowing to a smaller chin. Fringe and side-swept tops soften the forehead, and a fuller beard gives the jaw more weight." },
  diamond: { name: "Diamond", blurb: "Prominent cheekbones with a narrower forehead and chin. Add width at the forehead and fullness at the jaw to even things out." },
};
