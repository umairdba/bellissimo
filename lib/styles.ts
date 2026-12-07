import type { Shape } from "./faceshape";

export type HairType = "straight" | "wavy" | "curly";
export type BeardPref = "clean" | "stubble" | "beard" | "any";
export type HairArt = "buzz" | "side-part" | "pompadour" | "crop" | "fade-quiff" | "slick-back" | "curly-top" | "long-layers";
export type BeardArt = "clean" | "stubble" | "boxed" | "full" | "french";

export interface StyleDef {
  id: string; kind: "hair" | "beard"; name: string; hair?: HairArt; beard?: BeardArt;
  /** short description of the look */
  look: string;
  /** hair types it works with (hair styles only) */
  hairTypes?: HairType[];
  /** beard preferences it satisfies (beard styles only) */
  prefs?: BeardPref[];
  /** salon service it maps to (slug in the services table) */
  service: string;
  /** shapes it suits, with the reason shown to the customer. Earlier entries rank higher. */
  fits: [Shape, string][];
}

export const STYLES: StyleDef[] = [
  { id: "side-part", kind: "hair", name: "Classic side part", hair: "side-part", look: "Neat sides, a clean parting and a soft sweep of length on top.", hairTypes: ["straight", "wavy"], service: "haircut-styling",
    fits: [["oval", "Shows off your balanced proportions."], ["square", "The angled parting softens a strong jaw."], ["heart", "A side sweep covers the widest part of the forehead."], ["round", "Keep it a little higher at the front to add length."]] },
  { id: "textured-crop", kind: "hair", name: "Textured crop", hair: "crop", look: "Short, choppy top with a light fringe and tidy sides.", hairTypes: ["straight", "wavy", "curly"], service: "haircut",
    fits: [["oblong", "The fringe shortens a long face."], ["diamond", "A fringe adds width across the forehead."], ["heart", "The fringe balances a wider forehead."], ["oval", "Easy to maintain and keeps your shape."], ["square", "Texture takes the edge off a strong jaw."]] },
  { id: "fade-quiff", kind: "hair", name: "Fade with a quiff", hair: "fade-quiff", look: "Skin or low fade on the sides with volume swept up and back.", hairTypes: ["straight", "wavy"], service: "fade-haircut",
    fits: [["round", "Height on top and tight sides make the face look longer."], ["square", "Sharp lines match your jawline."], ["oval", "A modern look that suits your balance."], ["diamond", "Keep the top fuller so the cheekbones don't dominate."]] },
  { id: "pompadour", kind: "hair", name: "Pompadour", hair: "pompadour", look: "Tall, swept-back top with short faded sides.", hairTypes: ["straight", "wavy"], service: "haircut-styling",
    fits: [["round", "The height adds the length your face shape needs."], ["square", "A bold look that suits a strong jaw."], ["oval", "Works well when you want a statement."]] },
  { id: "buzz", kind: "hair", name: "Buzz cut", hair: "buzz", look: "Even, close crop all over. Very low maintenance.", hairTypes: ["straight", "wavy", "curly"], service: "haircut",
    fits: [["oval", "Clean and confident on balanced features."], ["square", "Highlights your jaw and cheekbones."]] },
  { id: "slick-back", kind: "hair", name: "Slick back", hair: "slick-back", look: "Hair combed straight back with a tidy taper at the sides.", hairTypes: ["straight", "wavy"], service: "haircut-styling",
    fits: [["oval", "Lets your face shape do the work."], ["square", "Smart, with the jawline on show."], ["diamond", "Keep the sides a little fuller to balance the cheekbones."]] },
  { id: "curly-top", kind: "hair", name: "Curls on top with a fade", hair: "curly-top", look: "Natural curls kept full on top, faded short at the sides.", hairTypes: ["curly", "wavy"], service: "fade-haircut",
    fits: [["round", "Volume on top lengthens the face."], ["oblong", "Keep the curls medium, not tall, to avoid adding more length."], ["oval", "Shows off your natural texture."], ["square", "Soft curls ease a strong jaw."], ["heart", "Curls at the front balance a narrow chin."]] },
  { id: "long-layers", kind: "hair", name: "Layered medium length", hair: "long-layers", look: "Longer layers that fall to the ears with natural movement.", hairTypes: ["straight", "wavy", "curly"], service: "haircut-styling",
    fits: [["oblong", "Width at the sides balances length."], ["diamond", "Fullness near the jaw evens out the cheekbones."], ["heart", "Layers around the jaw add weight below."], ["oval", "A relaxed look that suits any face with balance."]] },

  { id: "clean", kind: "beard", name: "Clean shave", beard: "clean", look: "A sharp, smooth finish with a hot-towel shave.", prefs: ["clean", "any"], service: "shave-steam",
    fits: [["oval", "Suits balanced features."], ["square", "Shows off your jaw."], ["oblong", "Keeps the face from looking longer."]] },
  { id: "stubble", kind: "beard", name: "Designer stubble", beard: "stubble", look: "Short, even growth with a clean neckline and cheek line.", prefs: ["stubble", "any", "clean"], service: "french-beard",
    fits: [["round", "Defines the jaw so the face looks sharper."], ["oval", "Easy and polished."], ["heart", "Adds a little weight along the jaw."], ["diamond", "Evens out a narrow chin."], ["square", "Keeps the look relaxed."], ["oblong", "Short, even growth adds width without adding length."]] },
  { id: "boxed", kind: "beard", name: "Short boxed beard", beard: "boxed", look: "Full, short and squared off, with crisp cheek and neck lines.", prefs: ["beard", "any", "stubble"], service: "french-beard",
    fits: [["oval", "Frames balanced features."], ["round", "Keep the sides short and a bit longer at the chin to lengthen the face."], ["diamond", "Adds fullness at the jaw."], ["heart", "Builds up a narrow chin."]] },
  { id: "full", kind: "beard", name: "Full beard", beard: "full", look: "Fuller, longer beard shaped to your face.", prefs: ["beard", "any"], service: "french-beard",
    fits: [["heart", "Gives a narrow chin more weight."], ["oblong", "Keep the sides full and the chin short to add width."], ["diamond", "Fullness at the jaw balances the cheekbones."], ["oval", "Suits you if you like a rugged look."]] },
  { id: "french", kind: "beard", name: "French beard", beard: "french", look: "Moustache joined to a defined chin beard, with clean cheeks.", prefs: ["beard", "stubble", "any"], service: "french-beard",
    fits: [["round", "The chin beard draws the face downwards and lengthens it."], ["square", "Keeps a strong jaw uncluttered."], ["oval", "A classic, tidy shape."]] },
];

export interface Pick { style: StyleDef; why: string }

/** Ranked suggestions for a face shape, filtered by hair type (haircuts) and beard preference (beards). */
export function recommend(shape: Shape, hairType: HairType, pref: BeardPref) {
  const rank = (s: StyleDef) => s.fits.findIndex(([sh]) => sh === shape);
  const pick = (list: StyleDef[], n: number): Pick[] => list.filter((s) => rank(s) >= 0).sort((a, b) => rank(a) - rank(b)).slice(0, n).map((s) => ({ style: s, why: s.fits[rank(s)][1] }));
  const hair = pick(STYLES.filter((s) => s.kind === "hair" && s.hairTypes!.includes(hairType)), 4);
  const beards = pick(STYLES.filter((s) => s.kind === "beard" && s.prefs!.includes(pref)), pref === "clean" ? 2 : 3);
  return { hair, beards };
}
