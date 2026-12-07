"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export function Countdown({ until }: { until: string }) {
  const router = useRouter();
  const end = new Date(until).getTime();
  const [left, setLeft] = useState(() => Math.max(0, end - Date.now()));
  useEffect(() => {
    const t = setInterval(() => {
      const l = Math.max(0, end - Date.now());
      setLeft(l);
      if (l === 0) { clearInterval(t); router.refresh(); }
    }, 1000);
    return () => clearInterval(t);
  }, [end, router]);
  const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
  return <span role="timer" aria-live="off" className="tabular-nums">{String(m).padStart(2, "0")}:{String(s).padStart(2, "0")}</span>;
}
