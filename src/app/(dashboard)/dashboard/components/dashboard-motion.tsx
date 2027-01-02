"use client";

import { useEffect, useRef, useState } from "react";

// Presentation-only count-up. The canonical formatted value is always present
// for assistive technology, updates never interpolate, and reduced-motion
// users see the final number immediately. Never animate an unavailable value.
function parseMetric(value: string) {
  const match = value.match(/^([−-]?₹?)([0-9][0-9,]*(?:\.\d+)?)(\s*(?:%|units?|orders?)?)$/i);
  if (!match) return null;
  const number = Number(match[2].replace(/,/g, ""));
  if (!Number.isFinite(number) || number === 0) return null;
  const digits = match[2].split(".")[1]?.length ?? 0;
  return {
    number,
    format: (n: number) => match[1] + n.toLocaleString("en-IN", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }) + match[3],
  };
}

export function DashboardNumber({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const hasPlayed = useRef(false);
  const [frame, setFrame] = useState<{ target: string; text: string } | null>(null);

  useEffect(() => {
    const target = parseMetric(value);
    if (hasPlayed.current || !target || !ref.current ||
        typeof IntersectionObserver === "undefined" ||
        window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let started = false;
    let previousStep = -1;
    const el = ref.current;
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting || started) return;
      started = true;
      hasPlayed.current = true;
      observer.disconnect();
      let start: number | null = null;
      const tick = (now: number) => {
        if (start === null) start = now;
        const progress = Math.min(1, (now - start) / 650);
        // Cap visible updates at ~18 to avoid heavy dashboard re-renders.
        const step = Math.floor(progress * 14);
        if (step !== previousStep || progress === 1) {
          previousStep = step;
          const eased = 1 - Math.pow(1 - progress, 3);
          setFrame(progress === 1 ? null : { target: value, text: target.format(target.number * eased) });
        }
        if (progress < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    }, { threshold: 0.2 });
    observer.observe(el);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value]);

  return (
    <span ref={ref} className="dashboard-number tabular-nums">
      <span className="sr-only">{value}</span>
      <span aria-hidden="true">{frame?.target === value ? frame.text : value}</span>
    </span>
  );
}

export function useDashboardReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => setReduced(mq.matches);
    change();
    mq.addEventListener("change", change);
    return () => mq.removeEventListener("change", change);
  }, []);
  return reduced;
}
