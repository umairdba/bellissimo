"use client";
import { useEffect } from "react";

/** Arms scroll-reveal animations for elements below the fold, then reveals each as it scrolls into view.
 *  Nothing is hidden before this runs, and nothing is hidden at all when the visitor prefers reduced motion. */
export function RevealInit() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const els = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal], [data-reveal-stagger], [data-reveal-photos], [data-snip]"));
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { (e.target as HTMLElement).classList.add("in"); io.unobserve(e.target); }
    }, { threshold: 0.18, rootMargin: "0px 0px -6% 0px" });
    for (const el of els) {
      if (el.getBoundingClientRect().top < window.innerHeight * 0.9) continue; // already on screen: leave it alone
      Array.from(el.children).forEach((c, i) => (c as HTMLElement).style.setProperty("--i", String(i)));
      el.classList.add("armed"); io.observe(el);
    }
    return () => io.disconnect();
  }, []);
  return null;
}
