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

const linkActions = [
  { href: '/website', icon: ShoppingCart, label: 'View Orders' },
  { href: '/finance?tab=reconciliation', icon: RotateCcw, label: 'Manage Returns' },
  { href: '/finance?tab=payouts', icon: Wallet, label: 'View Payments' },
  { href: '/products', icon: PackagePlus, label: 'Add Product' },
];

/**
 * Quick Actions — every row goes to a real destination.
 * "Sync Store Data" re-runs the dashboard's existing refresh (same as the
 * header refresh button); it does not invent a new sync pipeline.
 */
export function QuickActions({ onSync, syncing = false }: QuickActionsProps) {
  return (
    <Card className="seller-card relative overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-center gap-3 mb-4">
          <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Zap className="h-4 w-4" />
          </div>
          <h3 className="font-headline text-lg font-black tracking-tight text-foreground">
            Quick Actions
          </h3>
        </div>

        <div className="space-y-2">
          {linkActions.map((action) => (
            <Link
              key={action.href + action.label}
              href={action.href}
              className="group flex items-center gap-3 rounded-2xl border border-border bg-muted/40 px-3.5 py-3 text-foreground transition-all hover:border-primary/40 hover:bg-primary/5"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-primary shadow-sm"><action.icon className="h-4 w-4" /></span>
              <span className="text-sm font-bold flex-1">{action.label}</span>
              <ChevronRight className="h-4 w-4 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
            </Link>
          ))}

          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="group flex w-full items-center gap-3 rounded-2xl border border-border bg-muted/40 px-3.5 py-3 text-foreground transition-all hover:border-primary/40 hover:bg-primary/5 disabled:opacity-60"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-card text-emerald-600 shadow-sm"><RefreshCw className={cn('h-4 w-4', syncing && 'animate-spin')} /></span>
            <span className="text-sm font-bold flex-1 text-left">Sync Store Data</span>
            <ChevronRight className="h-4 w-4 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:text-primary" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
