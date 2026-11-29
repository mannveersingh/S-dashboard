"use client";
import { animate, useInView } from "framer-motion";
import { useEffect, useRef } from "react";

/** Counts up smoothly to the value (and animates between values on live updates). */
export default function Num({ v, fmt }: { v: number; fmt?: (n: number) => string }) {
  const ref = useRef<HTMLSpanElement>(null); const prev = useRef(0); const inView = useInView(ref, { once: true });
  useEffect(() => {
    if (!inView || !ref.current) return;
    const f = fmt ?? ((n: number) => Math.round(n).toLocaleString("en-IN"));
    const c = animate(prev.current, v, { duration: 1.1, ease: [0.16, 1, 0.3, 1], onUpdate: (n) => { if (ref.current) ref.current.textContent = f(n); } });
    prev.current = v; return () => c.stop();
  }, [v, inView, fmt]);
  return <span ref={ref}>0</span>;
}
