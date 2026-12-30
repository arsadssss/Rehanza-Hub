'use client';

import React from 'react';
import { ChevronDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

// Bade table sections ke liye Show/Hide pill — SKU Cost Master ke
// Expand/Collapse button jaisa hi style, taaki design same rahe.
export function ShowHideToggle({
  open,
  onToggle,
  label,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      className="bg-card border border-border text-foreground hover:text-foreground hover:bg-muted h-8 px-2.5 rounded-full flex items-center gap-1.5 transition-colors flex-shrink-0"
      aria-expanded={open}
      aria-label={open ? `Hide ${label}` : `Show ${label}`}
    >
      <span className="text-[11px] text-muted-foreground font-semibold">
        {open ? 'Hide' : 'Show'}
      </span>
      <ChevronDown
        className={cn(
          'h-3.5 w-3.5 transition-transform duration-200 text-foreground',
          open && 'rotate-180'
        )}
      />
    </Button>
  );
}
