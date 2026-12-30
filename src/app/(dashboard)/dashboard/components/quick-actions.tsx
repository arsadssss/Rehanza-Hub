'use client';

import Link from 'next/link';
import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import {
  ChevronRight,
  PackagePlus,
  RefreshCw,
  RotateCcw,
  ShoppingCart,
  Wallet,
  Zap,
} from 'lucide-react';

interface QuickActionsProps {
  onSync: () => void;
  syncing?: boolean;
}

const rowActions = [
  { href: '/finance?tab=reconciliation', icon: RotateCcw, label: 'Manage Returns' },
  { href: '/products', icon: PackagePlus, label: 'Add Product' },
];

/**
 * Quick Actions — reference "My Cards" style: black + orange mini cards on
 * top, remaining actions as compact rows. Every action goes to a real
 * destination; "Sync Store Data" re-runs the dashboard's existing refresh.
 */
export function QuickActions({ onSync, syncing = false }: QuickActionsProps) {
  return (
    <Card className="relative h-full overflow-hidden transition-all duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="flex h-full flex-col p-5">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Zap className="h-4 w-4" />
            </span>
            <h3 className="font-headline text-base font-black tracking-tight text-foreground">
              Quick Actions
            </h3>
          </div>
          <Link href="/tasks" className="text-[11px] font-black text-primary transition-colors hover:opacity-80">
            + View tasks
          </Link>
        </div>

        {/* Black + orange mini cards (reference My Cards) */}
        <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2">
          <Link
            href="/marketplace"
            className="finexy-card-black group relative overflow-hidden rounded-[1.25rem] p-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(16,16,16,0.30)]"
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2 py-0.5 text-[10px] font-black !text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Live
            </span>
            <ShoppingCart className="mt-5 h-6 w-6 text-white transition-transform group-hover:scale-110" />
            <p className="mt-2 text-sm font-black !text-white">View Orders</p>
            <p className="finexy-sub text-[11px] font-semibold">Rehanza Store</p>
          </Link>
          <Link
            href="/finance?tab=payouts"
            className="finexy-card-orange group relative overflow-hidden rounded-[1.25rem] p-4 transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_36px_rgba(255,90,31,0.35)]"
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black !text-white">
              <span className="h-1.5 w-1.5 rounded-full bg-white" /> Active
            </span>
            <Wallet className="mt-5 h-6 w-6 text-white transition-transform group-hover:scale-110" />
            <p className="mt-2 text-sm font-black !text-white">View Payments</p>
            <p className="finexy-sub text-[11px] font-semibold">All platforms</p>
          </Link>
        </div>

        {/* Remaining actions as compact rows */}
        <div className="mt-3 space-y-2">
          {rowActions.map((action) => (
            <Link
              key={action.href + action.label}
              href={action.href}
              className="group flex items-center gap-3 rounded-2xl border border-border bg-muted/40 px-3.5 py-2.5 text-foreground transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-primary shadow-sm">
                <action.icon className="h-4 w-4" />
              </span>
              <span className="flex-1 text-sm font-bold">{action.label}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}

          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="group flex w-full items-center gap-3 rounded-2xl border border-border bg-muted/40 px-3.5 py-2.5 text-foreground transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/5 disabled:opacity-60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-emerald-600 shadow-sm">
              <RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} />
            </span>
            <span className="flex-1 text-left text-sm font-bold">Sync Store Data</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
