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
  { href: '/reconciliation', icon: RotateCcw, label: 'Manage Returns' },
  { href: '/payments', icon: Wallet, label: 'View Payments' },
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
          <div className="seller-icon-chip h-9 w-9 bg-gradient-to-br from-amber-500 to-orange-600">
            <Zap className="h-4 w-4" />
          </div>
          <h3 className="font-headline text-lg font-black tracking-tight text-white">
            Quick Actions
          </h3>
        </div>

        <div className="space-y-2">
          {linkActions.map((action) => (
            <Link
              key={action.href + action.label}
              href={action.href}
              className="flex items-center gap-3 px-3.5 py-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.06] hover:border-indigo-400/30 text-slate-200 hover:text-white transition-all group"
            >
              <action.icon className="h-4 w-4 text-indigo-400 shrink-0" />
              <span className="text-sm font-bold flex-1">{action.label}</span>
              <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
            </Link>
          ))}

          <button
            type="button"
            onClick={onSync}
            disabled={syncing}
            className="w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl border border-white/[0.07] bg-white/[0.02] hover:bg-white/[0.06] hover:border-indigo-400/30 text-slate-200 hover:text-white transition-all group disabled:opacity-60"
          >
            <RefreshCw className={cn('h-4 w-4 text-emerald-400 shrink-0', syncing && 'animate-spin')} />
            <span className="text-sm font-bold flex-1 text-left">Sync Store Data</span>
            <ChevronRight className="h-4 w-4 text-slate-500 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
          </button>
        </div>
      </CardContent>
    </Card>
  );
}
