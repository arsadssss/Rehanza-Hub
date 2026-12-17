'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Tap-pill glide: ek hi pill active item ke peeche slide karta hai.
 * Container relative rakho, items par ref lagao, pill absolute render karo.
 */
export function useGlidePill(activeIndex: number, deps: unknown[] = [], fixedWidth?: number) {
  const containerRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<(HTMLElement | null)[]>([]);
  const [style, setStyle] = useState<React.CSSProperties>({ opacity: 0 });

  const measure = useCallback(() => {
    const el = itemRefs.current[activeIndex];
    const box = containerRef.current;
    if (!el || !box) { setStyle({ opacity: 0 }); return; }
    const w = fixedWidth ?? el.offsetWidth;
    setStyle({
      opacity: 1,
      transform: `translate(${el.offsetLeft + (el.offsetWidth - w) / 2}px, ${el.offsetTop}px)`,
      width: w,
      height: el.offsetHeight,
    });
  }, [activeIndex, fixedWidth]);

  useLayoutEffect(measure, [measure, ...deps]);
  useEffect(() => {
    window.addEventListener('resize', measure);
    const t = setTimeout(measure, 120);
    return () => { window.removeEventListener('resize', measure); clearTimeout(t); };
  }, [measure]);

  const setItemRef = (i: number) => (el: HTMLElement | null) => { itemRefs.current[i] = el; };
  return { containerRef, setItemRef, pillStyle: style };
}

export const glidePillClass =
  'pointer-events-none absolute left-0 top-0 rounded-full bg-foreground shadow-sm transition-all duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none';
