"use client";
import { useEffect, useState } from "react";

/** A short opening: two dark panels part to reveal the page. It runs once per visit, ignores the pointer, and
 *  removes itself. It is purely CSS-timed, so it can never get stuck over the page. */
export function Curtain() {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    let seen = false; try { seen = sessionStorage.getItem("bellissimo-curtain") === "1"; sessionStorage.setItem("bellissimo-curtain", "1"); } catch {}
    if (seen || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setGone(true); return; }
    const t = setTimeout(() => setGone(true), 2600); return () => clearTimeout(t);
  }, []);
  if (gone) return null;
  return (
    <div className="curtain" aria-hidden="true">
      <div className="curtain-l" /><div className="curtain-r" />
      <p className="curtain-mark">Bellissimo</p>
    </div>
  );
}
