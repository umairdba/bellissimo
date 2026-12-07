"use client";
import { useState } from "react";

/** Choose a picture from the computer or phone. It is shrunk in the browser (max 640px, JPEG) before it is sent. */
export function PhotoPicker({ currentUrl, name }: { currentUrl: string | null; name: string }) {
  const [data, setData] = useState(""); const [err, setErr] = useState(""); const [remove, setRemove] = useState(false);
  const shown = data || (remove ? "" : currentUrl || "");
  async function pick(file?: File | null) {
    setErr("");
    if (!file) return;
    if (!file.type.startsWith("image/")) { setErr("Please choose a picture (JPG or PNG)."); return; }
    try {
      const bmp = await createImageBitmap(file);
      const scale = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      const g = c.getContext("2d"); if (!g) throw new Error("no canvas");
      g.fillStyle = "#ffffff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
      setData(c.toDataURL("image/jpeg", 0.85)); setRemove(false);
    } catch { setErr("That picture could not be opened. Try a different one."); }
  }
  return (
    <div>
      <div className="flex items-center gap-4">
        <div className="size-24 shrink-0 overflow-hidden border border-champagne bg-cream grid place-items-center text-xs text-stone">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {shown ? <img src={shown} alt="Photo preview" className="size-full object-cover" /> : "No photo"}
        </div>
        <div className="space-y-2">
          <label className="btn btn-line !min-h-10 cursor-pointer">Choose a picture<input type="file" accept="image/*" aria-label="Choose a picture" className="sr-only" onChange={(e) => pick(e.target.files?.[0])} /></label>
          {(currentUrl || data) && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removePhoto" checked={remove} onChange={(e) => { setRemove(e.target.checked); if (e.target.checked) setData(""); }} />Remove the photo</label>}
        </div>
      </div>
      <input type="hidden" name={name} value={data} />
      {err && <p role="alert" className="mt-2 text-sm text-red-800">{err}</p>}
    </div>
  );
}
