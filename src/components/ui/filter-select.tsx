"use client";

import { CalendarDays, ChevronDown, SlidersHorizontal, Store, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type FilterValue = string | number;
type FilterOption<T extends FilterValue> = { value: T; label: string; disabled?: boolean };

// A compact, accessible native picker. Keep the selected value and its existing
// handler in the caller; this component deliberately owns no filter state.
export function FilterSelect<T extends FilterValue>({
  label, icon, value, options, onChange, className, disabled,
}: {
  label: string;
  icon?: LucideIcon;
  value: T;
  options: readonly FilterOption<T>[];
  onChange: (value: T) => void;
  className?: string;
  disabled?: boolean;
}) {
  const Icon = icon ?? (/date|month|period/i.test(label) ? CalendarDays : /account/i.test(label) ? Users : /platform|channel/i.test(label) ? Store : SlidersHorizontal);
  return (
    <label className={cn("block min-w-0 w-full rounded-xl border border-border bg-card px-2.5 py-1.5 sm:px-3", className)}>
      <span className="flex items-center gap-1 text-[10px] font-semibold text-muted-foreground sm:text-xs">
        <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />{label}
      </span>
      <span className="relative block min-w-0">
        <select
          aria-label={label}
          value={String(value)}
          disabled={disabled}
          onChange={(e) => {
            const option = options.find(o => String(o.value) === e.target.value);
            if (option && !option.disabled) onChange(option.value);
          }}
          className="h-8 w-full min-w-0 appearance-none truncate rounded-md bg-transparent pr-5 text-xs font-bold text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50 sm:text-sm"
        >
          {options.map(o => <option key={String(o.value)} value={String(o.value)} disabled={o.disabled}>{o.label}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-0 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
      </span>
    </label>
  );
}
