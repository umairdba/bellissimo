"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { classify, combine, isFrontal, measure, SHAPES, SHAPE_INFO, type Measure, type Shape } from "@/lib/faceshape";
import { recommend, type BeardPref, type HairType, type Pick } from "@/lib/styles";
import { pkr } from "@/lib/format";

type SlotKey = "front" | "left" | "right";
const SLOTS: { key: SlotKey; label: string; hint: string }[] = [
  { key: "front", label: "Front", hint: "Look straight at the camera, hair off your forehead." },
  { key: "left", label: "Slightly left", hint: "Turn your head a little to the left (optional)." },
  { key: "right", label: "Slightly right", hint: "Turn your head a little to the right (optional)." },
];
type Photo = { canvas: HTMLCanvasElement; url: string };
type Note = { slot: SlotKey; text: string; ok: boolean };

declare global { interface Window { faceapi?: any } }

const MAX_SIDE = 720;
function toCanvas(src: CanvasImageSource, w: number, h: number) {
  const k = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement("canvas"); c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext("2d")!.drawImage(src, 0, 0, c.width, c.height);
  return c;
}
async function fileToCanvas(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Please choose an image file.");
  if (file.size > 25 * 1024 * 1024) throw new Error("That image is too large. Please choose a smaller photo.");
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions).catch(() => { throw new Error("We couldn't read that image. Please try another photo."); });
  const c = toCanvas(bmp, bmp.width, bmp.height); bmp.close?.();
  return c;
}
const toPhoto = (canvas: HTMLCanvasElement): Photo => ({ canvas, url: canvas.toDataURL("image/jpeg", 0.8) });

let engine: Promise<any> | null = null;
function loadEngine() {
  if (!engine) engine = (async () => {
    if (!window.faceapi) await new Promise<void>((res, rej) => { const s = document.createElement("script"); s.src = "/vendor/face-api.js"; s.onload = () => res(); s.onerror = () => rej(new Error("engine")); document.head.appendChild(s); });
    const f = window.faceapi;
    await Promise.all([f.nets.tinyFaceDetector.loadFromUri("/models"), f.nets.faceLandmark68Net.loadFromUri("/models")]);
    return f;
  })().catch((e) => { engine = null; throw e; });
  return engine;
}

function CameraDialog({ open, onClose, onShot }: { open: boolean; onClose: () => void; onShot: (c: HTMLCanvasElement) => void }) {
  const ref = useRef<HTMLDialogElement>(null); const video = useRef<HTMLVideoElement>(null); const stream = useRef<MediaStream | null>(null);
  const [err, setErr] = useState("");
  const stop = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; };
  useEffect(() => {
    const d = ref.current; if (!d) return;
    if (!open) { stop(); if (d.open) d.close(); return; }
    setErr(""); if (!d.open) d.showModal();
    let off = false;
    navigator.mediaDevices?.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 } }, audio: false })
      .then((s) => { if (off) { s.getTracks().forEach((t) => t.stop()); return; } stream.current = s; if (video.current) { video.current.srcObject = s; void video.current.play(); } })
      .catch(() => setErr("We couldn't open the camera. Please allow camera access in your browser, or upload a photo instead."));
    return () => { off = true; stop(); };
  }, [open]);
  const shoot = () => { const v = video.current; if (!v || !v.videoWidth) return; onShot(toCanvas(v, v.videoWidth, v.videoHeight)); onClose(); };
  return (
    <dialog ref={ref} aria-labelledby="cam-t" onClose={onClose} className="m-auto w-[min(94vw,32rem)] border border-ink bg-ivory p-5 backdrop:bg-ink/60">
      <h2 id="cam-t" className="text-xl">Take a photo</h2>
      {err ? <p role="alert" className="mt-4 text-sm text-red-800">{err}</p> : (
        <video ref={video} playsInline muted aria-label="Camera preview" className="mt-4 w-full bg-ink [transform:scaleX(-1)]" />
      )}
      <div className="mt-4 flex gap-3">
        {!err && <button type="button" className="btn btn-solid" onClick={shoot}>Take photo</button>}
        <button type="button" className="btn btn-line" onClick={onClose}>{err ? "Close" : "Cancel"}</button>
      </div>
    </dialog>
  );
}

const HAIR_TYPES: [HairType, string][] = [["straight", "Straight"], ["wavy", "Wavy"], ["curly", "Curly"]];
const BEARDS: [BeardPref, string][] = [["clean", "Clean-shaven"], ["stubble", "Stubble"], ["beard", "A proper beard"], ["any", "No preference"]];

export function StyleFinder({ services }: { services: Record<string, { name: string; price: number }> }) {
  const [photos, setPhotos] = useState<Partial<Record<SlotKey, Photo>>>({});
  const [cam, setCam] = useState<SlotKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notes, setNotes] = useState<Note[]>([]);
  const [shape, setShape] = useState<Shape | null>(null);
  const [detected, setDetected] = useState<Shape | null>(null);
  const [hair, setHair] = useState<HairType>("straight");
  const [pref, setPref] = useState<BeardPref>("any");
  const [loaded, setLoaded] = useState(0);

  const setPhoto = (k: SlotKey, c: HTMLCanvasElement | null) => { setError(""); setPhotos((p) => { const n = { ...p }; if (c) n[k] = toPhoto(c); else delete n[k]; return n; }); };
  const onFile = async (k: SlotKey, f?: File | null) => { if (!f) return; try { setPhoto(k, await fileToCanvas(f)); } catch (e) { setError((e as Error).message); } };

  async function analyse() {
    setBusy(true); setError(""); setNotes([]);
    try {
      let f: any;
      try { f = await loadEngine(); } catch { throw new Error("The face tool could not load. Please check your connection and try again."); }
      const found: { slot: SlotKey; m: Measure }[] = []; const ns: Note[] = [];
      for (const s of SLOTS) {
        const ph = photos[s.key]; if (!ph) continue;
        const det = await f.detectSingleFace(ph.canvas, new f.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.4 })).withFaceLandmarks();
        if (!det) { ns.push({ slot: s.key, ok: false, text: "No face found. Try better light, face the camera and keep your hair off your forehead." }); continue; }
        let m: Measure; try { m = measure(det.landmarks.positions.map((p: { x: number; y: number }) => ({ x: p.x, y: p.y }))); } catch { ns.push({ slot: s.key, ok: false, text: "We couldn't measure this photo. Please retake it." }); continue; }
        found.push({ slot: s.key, m });
        ns.push(isFrontal(m) ? { slot: s.key, ok: true, text: "Face found and used." } : { slot: s.key, ok: true, text: s.key === "front" ? "Face found, but your head is turned a little." : "Face found. Turned too far to measure from, so it was only used as a check." });
      }
      setNotes(ns);
      if (found.length === 0) throw new Error("We couldn't find a face in your photos. Please retake the front photo facing the camera in good light.");
      const usable = found.filter((x) => isFrontal(x.m)); const basis = (usable.length ? usable : found).map((x) => x.m);
      const s = classify(combine(basis)); setDetected(s); setShape(s);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const reset = () => { setPhotos({}); setShape(null); setDetected(null); setNotes([]); setError(""); };
  const rec = useMemo(() => (shape ? recommend(shape, hair, pref) : null), [shape, hair, pref]);
  const [enabled, setEnabled] = useState(false);
  const [consent, setConsent] = useState(false);
  const [prev, setPrev] = useState<Record<string, { state: "busy" | "done" | "err"; img?: string; msg?: string }>>({});
  useEffect(() => { fetch("/api/tryon").then((r) => r.json()).then((j) => setEnabled(!!j.enabled)).catch(() => {}); }, []);
  async function tryOn(id: string) {
    const ph = photos.front; if (!ph) return;
    setPrev((p) => ({ ...p, [id]: { state: "busy" } }));
    try {
      const blob: Blob = await new Promise((res, rej) => ph.canvas.toBlob((b) => (b ? res(b) : rej()), "image/jpeg", 0.85));
      const fd = new FormData(); fd.append("photo", blob, "photo.jpg"); fd.append("style", id); fd.append("consent", "yes");
      const r = await fetch("/api/tryon", { method: "POST", body: fd }); const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Preview failed.");
      setPrev((p) => ({ ...p, [id]: { state: "done", img: j.image } }));
    } catch (e) { setPrev((p) => ({ ...p, [id]: { state: "err", msg: (e as Error).message || "Preview failed." } })); }
  }
  const Preview = ({ id }: { id: string }) => {
    const v = prev[id];
    return (
      <div className="aspect-square bg-cream grid place-items-center overflow-hidden text-center">
        {v?.state === "done" ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={v.img} alt="Preview of this style on your photo" className="size-full object-cover" />
          : v?.state === "busy" ? <p role="status" className="text-sm text-stone px-4">Creating your preview… about 20 seconds</p>
          : <div className="px-4">{v?.state === "err" && <p role="alert" className="text-xs text-red-800 mb-2">{v.msg}</p>}
              {enabled ? <button type="button" className="btn btn-line !min-h-10 disabled:opacity-40" disabled={!consent || !photos.front} onClick={() => void tryOn(id)}>{v?.state === "err" ? "Try again" : "See it on me"}</button> : <p className="text-xs text-stone">Photo preview coming soon.</p>}</div>}
      </div>
    );
  };

  const Card = ({ p }: { p: Pick }) => {
    const svc = services[p.style.service];
    return (
      <li className="border border-champagne bg-white/40 p-5 flex flex-col">
        {enabled && <Preview id={p.style.id} />}
        <h3 className="mt-4 text-xl">{p.style.name}</h3>
        <p className="mt-1 text-sm text-stone">{p.style.look}</p>
        <p className="mt-3 text-sm"><span className="eyebrow">Why it suits you</span><br />{p.why}</p>
        <p className="mt-auto pt-5">{svc ? <Link href={`/book?service=${p.style.service}`} className="btn btn-line !min-h-10">Book {svc.name} · {pkr(svc.price)}</Link> : <span className="text-xs text-stone">Ask us about this style at the salon.</span>}</p>
      </li>
    );
  };

  return (
    <div>
      <p className="max-w-2xl border border-bronze/40 bg-cream p-4 text-sm leading-relaxed"><strong>Your privacy.</strong> Finding your face shape happens on your own phone or computer; nothing is uploaded.{enabled && <> Only if you tick the box below and tap &ldquo;See it on me&rdquo; is your front photo sent to an AI image service to draw the preview. We don&rsquo;t keep it, and it disappears when you leave this page.</>}</p>

      {!shape && (
        <section aria-labelledby="ph-h" className="mt-10">
          <h2 id="ph-h" className="text-2xl">1. Add your photos</h2>
          <p className="mt-2 max-w-2xl text-sm text-stone">A front photo is enough. Add the two angles for a better check. Good light, no hat or glasses, hair off the forehead.</p>
          <ul className="mt-6 grid gap-5 md:grid-cols-3">
            {SLOTS.map((s) => (
              <li key={s.key} className="border border-champagne p-4">
                <p className="font-medium">{s.label}{s.key === "front" && <span className="text-stone text-sm"> (required)</span>}</p>
                <p className="text-xs text-stone mt-1">{s.hint}</p>
                <div className="mt-3 aspect-[4/5] bg-cream grid place-items-center overflow-hidden">
                  {photos[s.key] ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={photos[s.key]!.url} alt={`${s.label} photo preview`} className="size-full object-cover" /> : <span className="text-xs text-stone px-4 text-center">No photo yet</span>}
                </div>
                {notes.find((n) => n.slot === s.key) && <p className={`mt-2 text-xs ${notes.find((n) => n.slot === s.key)!.ok ? "text-stone" : "text-red-800"}`}>{notes.find((n) => n.slot === s.key)!.text}</p>}
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className="btn btn-line !min-h-10" onClick={() => setCam(s.key)}>Use camera</button>
                  <label className="btn btn-line !min-h-10 cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink">Upload photo
                    <input type="file" accept="image/*" className="sr-only" aria-label={`Upload ${s.label.toLowerCase()} photo`} onChange={(e) => { void onFile(s.key, e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {photos[s.key] && <button type="button" className="btn btn-line !min-h-10" onClick={() => setPhoto(s.key, null)}>Remove</button>}
                </div>
              </li>
            ))}
          </ul>
          {error && <p role="alert" className="mt-5 text-sm text-red-800">{error}</p>}
          <p className="mt-6"><button type="button" className="btn btn-solid disabled:opacity-40 disabled:cursor-not-allowed" disabled={!photos.front || busy} onClick={analyse}>{busy ? "Analysing on your device…" : "Find my styles"}</button></p>
          {busy && <p role="status" className="mt-3 text-sm text-stone">The first time takes a few seconds while the tool loads.</p>}
        </section>
      )}

      {shape && rec && (
        <div aria-live="polite">
          <section aria-labelledby="fs-h" className="mt-10 grid gap-8 md:grid-cols-[1fr_1fr]">
            <div>
              <p className="eyebrow">Your face shape</p>
              <h2 id="fs-h" className="mt-2 text-4xl">{SHAPE_INFO[shape].name}</h2>
              <p className="mt-3 text-stone leading-relaxed">{SHAPE_INFO[shape].blurb}</p>
              <p className="mt-4 text-xs text-stone">This is an estimate from {Object.keys(photos).length} photo{Object.keys(photos).length === 1 ? "" : "s"}. If it doesn&rsquo;t look right, choose your shape below.</p>
              <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Choose your face shape">
                {SHAPES.map((s) => <button key={s} type="button" aria-pressed={shape === s} onClick={() => setShape(s)} className={`min-h-10 border px-4 text-sm ${shape === s ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>{SHAPE_INFO[s].name}{detected === s ? " (detected)" : ""}</button>)}
              </div>
            </div>
            <div className="space-y-5">
              <div><p className="eyebrow">Your hair</p><div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Hair type">{HAIR_TYPES.map(([k, l]) => <button key={k} type="button" aria-pressed={hair === k} onClick={() => setHair(k)} className={`min-h-10 border px-4 text-sm ${hair === k ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>{l}</button>)}</div></div>
              <div><p className="eyebrow">Facial hair</p><div className="mt-2 flex flex-wrap gap-2" role="group" aria-label="Facial hair preference">{BEARDS.map(([k, l]) => <button key={k} type="button" aria-pressed={pref === k} onClick={() => setPref(k)} className={`min-h-10 border px-4 text-sm ${pref === k ? "bg-ink text-ivory border-ink" : "border-champagne hover:border-bronze"}`}>{l}</button>)}</div></div>
            </div>
          </section>

          {enabled && <label className="mt-10 flex max-w-2xl items-start gap-3 text-sm"><input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-5" /><span>I agree to send my front photo to an AI image service to create style previews of my face. It is not stored by Bellissimo.</span></label>}
          {!photos.front && enabled && <p className="mt-2 text-xs text-stone">Previews need your front photo. Start again to add one.</p>}
          <section aria-labelledby="hc-h" className="mt-12">
            <h2 id="hc-h" className="text-2xl">Haircuts that suit you</h2>
            {rec.hair.length === 0 ? <p className="mt-4 text-stone text-sm">No match for that combination. Ask your stylist in the salon.</p> : <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">{rec.hair.map((p) => <Card key={p.style.id} p={p} />)}</ul>}
          </section>
          <section aria-labelledby="bd-h" className="mt-12">
            <h2 id="bd-h" className="text-2xl">{pref === "clean" ? "Finish" : "Beard styles"}</h2>
            {rec.beards.length === 0 ? <p className="mt-4 text-stone text-sm">No match for that combination. Ask your stylist in the salon.</p> : <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{rec.beards.map((p) => <Card key={p.style.id} p={p} />)}</ul>}
          </section>
          <p className="mt-10 max-w-2xl text-xs text-stone leading-relaxed">A guide, not a rule. Your stylist will adjust for how your hair grows, its thickness and what you like. Women&rsquo;s styles will be added once the salon&rsquo;s women&rsquo;s menu is confirmed.</p>
          <p className="mt-6 flex flex-wrap gap-3"><Link href="/book" className="btn btn-solid">Book an appointment</Link><button type="button" className="btn btn-line" onClick={reset}>Start again</button></p>
        </div>
      )}
      <CameraDialog open={cam !== null} onClose={() => setCam(null)} onShot={(c) => { if (cam) setPhoto(cam, c); }} />
    </div>
  );
}
