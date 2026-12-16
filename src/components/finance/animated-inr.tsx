"use client";

import { useEffect, useRef, useState } from "react";
import { formatINR } from "@/lib/format";

/** Animated INR counter — counts up/down to the value on render/change. */
export function AnimatedINR({ value, className }: { value: number; className?: string }) {
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    const end = value || 0;
    if (from === end) {
      setDisplay(end);
      return;
    }
    const duration = 900;
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const current = from + (end - from) * eased;
      setDisplay(current);
      fromRef.current = current;
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = end;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span className={className}>{formatINR(display)}</span>;
}
