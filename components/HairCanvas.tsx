"use client";
import { useEffect, useRef } from "react";

/* Decoration only: faint hair strands, a comb sweep and snipping scissors.
   Not rendered for visitors who prefer reduced motion; paused off-screen or in a hidden tab. */
type Strand = { x: number; y: number; len: number; ang: number; curl: number; ph: number; sp: number; w: number; a: number; blur: boolean; col: string };
type Piece = { x: number; y: number; vx: number; vy: number; r: number; vr: number; l: number; life: number };

const VIS = 0.6; // overall visibility
const rnd = (a: number, b: number) => a + Math.random() * (b - a);

export function HairCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) { cv.style.display = "none"; return; }
    const c = cv.getContext("2d");
    if (!c) return;

    let W = 0, H = 0, raf = 0, running = false, visible = true;
    let strands: Strand[] = [];
    const pieces: Piece[] = [];
    let lastClosed = false;
    const t0 = performance.now();

    const build = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = W < 640 ? 110 : 240;
      strands = Array.from({ length: n }, () => {
        const near = Math.random() < 0.25;
        return {
          x: rnd(-60, W * 0.7), y: rnd(H * 0.3, H + 40), len: rnd(W * 0.3, W * 0.62),
          ang: rnd(-0.55, -0.15), curl: rnd(-60, 60), ph: rnd(0, 6.28), sp: rnd(0.4, 1),
          w: near ? rnd(1.4, 2.4) : rnd(0.5, 1.1), a: near ? rnd(0.1, 0.18) : rnd(0.1, 0.3),
          blur: near, col: Math.random() < 0.55 ? "217,204,182" : "249,115,22",
        };
      });
    };

    const snip = (t: number) => { const cyc = t % 3.2; return cyc > 1.6 ? 0.5 : 0.28 + 0.26 * Math.cos(cyc * 14); };

    let last = 0;
    const frame = (now: number) => {
      if (!running) return;
      if (now - last < 33) { raf = requestAnimationFrame(frame); return; }
      last = now;
      const t = (now - t0) / 1000;
      c.clearRect(0, 0, W, H);
      const cx = ((t * 70) % (W + 260)) - 130;
      const px = W - Math.min(130, W * 0.2), py = Math.max(60, H * 0.2);
      for (const s of strands) {
        const x0 = s.x + Math.sin(t * s.sp + s.ph) * 6, y0 = s.y;
        const ex = x0 + Math.cos(s.ang) * s.len, ey = y0 + Math.sin(s.ang) * s.len;
        const mx = (x0 + ex) / 2;
        let my = (y0 + ey) / 2 + s.curl + Math.sin(t * s.sp * 1.3 + s.ph) * 10;
        const d = mx - cx; my += Math.exp(-(d * d) / 4500) * 26;
        c.strokeStyle = `rgba(${s.col},${(s.a * (s.blur ? 0.55 : 1) * VIS).toFixed(3)})`;
        c.lineWidth = s.blur ? s.w * 2.6 : s.w;
        c.beginPath(); c.moveTo(x0, y0); c.quadraticCurveTo(mx, my, Math.min(ex, px + 10), ey); c.stroke();
      }
      // comb
      c.save(); c.translate(cx, H / 2); c.rotate(-0.35);
      c.fillStyle = `rgba(249,115,22,${0.2 * VIS})`; c.fillRect(-9, -H * 0.6, 18, H * 1.2);
      for (let k = -H * 0.6; k < H * 0.6; k += 7) c.fillRect(-43, k, 34, 2.4);
      c.restore();
      // scissors
      const a = snip(t);
      c.save(); c.translate(px, py); c.rotate(0.5);
      c.fillStyle = `rgba(217,204,182,${0.3 * VIS})`;
      c.save(); c.rotate(-a); c.beginPath(); c.moveTo(0, 0); c.lineTo(-120, -5); c.lineTo(-120, 2); c.closePath(); c.fill(); c.restore();
      c.save(); c.rotate(a); c.beginPath(); c.moveTo(0, 0); c.lineTo(-120, 5); c.lineTo(-120, -2); c.closePath(); c.fill(); c.restore();
      c.strokeStyle = `rgba(249,115,22,${0.35 * VIS})`; c.lineWidth = 3;
      c.beginPath(); c.arc(34, -18, 13, 0, 6.28); c.stroke(); c.beginPath(); c.arc(34, 18, 13, 0, 6.28); c.stroke();
      c.restore();
      const closed = a < 0.16;
      if (closed && !lastClosed) {
        for (let n = 0; n < 5; n++) pieces.push({ x: px - 88 + rnd(-8, 8), y: py - 48 + rnd(-6, 6) + 40, vx: rnd(-20, 10), vy: rnd(10, 40), r: rnd(0, 6), vr: rnd(-4, 4), l: rnd(14, 30), life: 1 });
      }
      lastClosed = closed;
      for (let q = pieces.length - 1; q >= 0; q--) {
        const p = pieces[q];
        p.x += p.vx * 0.033; p.y += p.vy * 0.033; p.vy += 60 * 0.033; p.r += p.vr * 0.033; p.life -= 0.012;
        if (p.life <= 0 || p.y > H + 20) { pieces.splice(q, 1); continue; }
        c.save(); c.translate(p.x, p.y); c.rotate(p.r);
        c.strokeStyle = `rgba(217,204,182,${0.45 * p.life * VIS})`; c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(5, p.l / 2, 0, p.l); c.stroke(); c.restore();
      }
      raf = requestAnimationFrame(frame);
    };

    const start = () => { if (running || !visible || document.hidden || mq.matches) return; running = true; raf = requestAnimationFrame(frame); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    build();
    const ro = new ResizeObserver(() => { build(); });
    ro.observe(cv);
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); });
    io.observe(cv);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", vis);
    const mqf = () => { if (mq.matches) { stop(); cv.style.display = "none"; } };
    mq.addEventListener("change", mqf);
    start();
    return () => { stop(); ro.disconnect(); io.disconnect(); document.removeEventListener("visibilitychange", vis); mq.removeEventListener("change", mqf); };
  }, []);

  return <canvas ref={ref} aria-hidden="true" data-hair-canvas className="pointer-events-none absolute inset-0 -z-10 h-full w-full" />;
}
