"use client";

import React from 'react';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';

interface VendorFinancialCardProps {
  name: string;
  totalPurchase: number;
  totalPaid: number;
  balanceDue: number;
  index: number;
  onClick?: () => void;
}

const colorThemes = [
  {
    badge: "bg-rose-500/10 text-rose-600",
    highlight: "bg-muted/50"
  },
  {
    badge: "bg-emerald-500/10 text-emerald-600",
    highlight: "bg-muted/50"
  },
  {
    badge: "bg-primary/10 text-primary",
    highlight: "bg-muted/50"
  },
  {
    badge: "bg-amber-500/10 text-amber-600",
    highlight: "bg-muted/50"
  }
];

export function VendorFinancialCard({ 
  name, 
  totalPurchase, 
  totalPaid, 
  balanceDue, 
  index,
  onClick 
}: VendorFinancialCardProps) {
  const theme = colorThemes[index % colorThemes.length];
  const isSettled = balanceDue <= 0;

  return (
    <div 
      onClick={onClick}
      className={cn(
        "group relative cursor-pointer rounded-[1.5rem] border border-border bg-card p-5 text-card-foreground shadow-sm transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]",
      )}
    >
      {/* Header */}
      <div className="flex justify-between items-start">
         <h3 className="mr-2 truncate text-base font-semibold text-foreground" title={name}>{name}</h3>
         <span className={cn(
           "px-3 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider",
           isSettled ? "bg-emerald-500/10 text-emerald-600" : theme.badge
         )}>
            {isSettled ? "Settled" : "Due"}
         </span>
      </div>

      {/* Info Rows */}
      <div className="mt-6 space-y-3 text-sm text-muted-foreground">
         <div className="flex justify-between items-center">
            <span>Total Purchase</span>
            <span className="font-bold text-foreground">
               {formatINR(totalPurchase)}
            </span>
         </div>

         <div className="flex justify-between items-center">
            <span>Total Paid</span>
            <span className="font-bold text-foreground">
               {formatINR(totalPaid)}
            </span>
         </div>
      </div>

      {/* Footer Highlight */}
      <div className={cn(
        "mt-6 flex items-center justify-between rounded-2xl p-4 transition-colors duration-300",
        theme.highlight,
        "group-hover:bg-muted"
      )}>
         <span className="text-xs font-bold uppercase text-muted-foreground">Balance Due</span>
         <span className={cn(
           "text-xl font-black",
           isSettled ? "text-emerald-600" : "text-foreground"
         )}>
            {formatINR(balanceDue)}
         </span>
      </div>
    </div>
  );
}
