"use client";
/* eslint-disable @next/next/no-img-element */
import { useRef, useState } from "react";

export function Lightbox({ images }: { images: { src: string; alt: string }[] }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [i, setI] = useState(0);
  const open = (n: number) => { setI(n); dialog.current?.showModal(); };
  const step = (d: number) => setI((x) => (x + d + images.length) % images.length);

  return (
    <>
      <ul className="columns-2 md:columns-3 gap-3 [&>li]:mb-3">
        {images.map((im, n) => (
          <li key={im.src} className="break-inside-avoid">
            <button type="button" onClick={() => open(n)} className="block w-full overflow-hidden bg-champagne/50 group" aria-label={`Open photo ${n + 1} of ${images.length}`}>
              <img src={im.src} alt={im.alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" className="w-full h-auto transition-transform duration-700 group-hover:scale-[1.03]" />
            </button>
          </li>
        ))}
      </ul>
      <dialog
        ref={dialog}
        onClick={(e) => e.target === dialog.current && dialog.current?.close()}
        onKeyDown={(e) => { if (e.key === "ArrowRight") step(1); if (e.key === "ArrowLeft") step(-1); }}
        className="m-auto max-w-[min(92vw,64rem)] w-full bg-transparent backdrop:bg-ink/85 p-0 open:flex flex-col items-center"
        aria-label="Photo viewer"
      >
        <img src={images[i].src} alt={images[i].alt} referrerPolicy="no-referrer" className="max-h-[80vh] w-auto max-w-full object-contain" />
        <div className="mt-4 flex gap-3 text-xs tracking-[0.14em] uppercase text-ivory">
          <button type="button" onClick={() => step(-1)} className="px-4 py-2 border border-ivory/40">Prev</button>
          <span className="py-2">{i + 1} / {images.length}</span>
          <button type="button" onClick={() => step(1)} className="px-4 py-2 border border-ivory/40">Next</button>
          <button type="button" onClick={() => dialog.current?.close()} className="px-4 py-2 border border-ivory/40">Close</button>
        </div>
      </dialog>
    </>
  );
}
