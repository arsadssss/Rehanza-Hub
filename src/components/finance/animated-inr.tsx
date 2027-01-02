"use client";

import { formatINR } from "@/lib/format";

/**
 * INR value — final amount only, no count-up. A counting animation
 * shows intermediate amounts (e.g. ₹2,917 on the way to ₹36,464)
 * that read as real figures, so the value renders as-is; callers
 * show a skeleton while the real total is still loading.
 */
export function AnimatedINR({ value, className }: { value: number; className?: string }) {
  return <span className={className}>{formatINR(value || 0)}</span>;
}
