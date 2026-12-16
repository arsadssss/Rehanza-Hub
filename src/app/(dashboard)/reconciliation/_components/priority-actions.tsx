'use client';

import React from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { formatINRWithDecimals } from '@/lib/format';
import {
  Rocket,
  ShieldCheck,
  Eye,
  AlertTriangle,
  OctagonX,
  ArrowRight,
  Sparkles,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { SkuDecisionRecommendation, DecisionState } from '@/lib/reconciliation/types';

interface PriorityActionsProps {
  priorityActions: SkuDecisionRecommendation[] | null;
  loading: boolean;
}

const DECISION_BADGES: Record<
  DecisionState,
  { label: string; bg: string; text: string; border: string; icon: any }
> = {
  SCALE: {
    label: 'SCALE',
    bg: 'bg-emerald-500/10',
    text: 'text-emerald-600',
    border: 'border-emerald-500/30',
    icon: Rocket,
  },
  HEALTHY: {
    label: 'HEALTHY',
    bg: 'bg-muted',
    text: 'text-foreground',
    border: 'border-border',
    icon: ShieldCheck,
  },
  MONITOR: {
    label: 'MONITOR',
    bg: 'bg-primary/10',
    text: 'text-primary',
    border: 'border-primary/30',
    icon: Eye,
  },
  REVIEW: {
    label: 'REVIEW',
    bg: 'bg-amber-500/10',
    text: 'text-amber-600',
    border: 'border-amber-500/30',
    icon: AlertTriangle,
  },
  STOP: {
    label: 'STOP',
    bg: 'bg-rose-500/10',
    text: 'text-rose-600',
    border: 'border-rose-500/30',
    icon: OctagonX,
  },
};

export function PriorityActions({ priorityActions, loading }: PriorityActionsProps) {
  if (loading || !priorityActions) {
    return (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            className="bg-card border border-border p-5 rounded-[1.5rem] space-y-3"
          >
            <Skeleton className="h-5 w-32 bg-muted/50" />
            <Skeleton className="h-4 w-48 bg-muted/50" />
            <Skeleton className="h-10 w-full bg-muted/50" />
          </div>
        ))}
      </div>
    );
  }

  if (priorityActions.length === 0) {
    return null;
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold tracking-tight text-foreground flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-primary" />
            <span>High Priority Operational Actions</span>
          </h3>
          <p className="text-sm text-muted-foreground mt-0.5">
            Immediate scaling opportunities and loss prevention ranked by commercial impact
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {priorityActions.map((item, idx) => {
          const badge = DECISION_BADGES[item.decision] || DECISION_BADGES.MONITOR;
          const Icon = badge.icon;
          const isProfitPos = item.metrics.profit >= 0;

          return (
            <Card
              key={`${item.sku}-${idx}`}
              className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm hover:border-foreground/20 transition-all flex flex-col justify-between"
            >
              <CardContent className="p-4 sm:p-5 space-y-3.5">
                {/* Header: SKU & Decision Badge */}
                <div className="flex items-start justify-between gap-2">
                  <div className="truncate">
                    <span className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">
                      Priority #{idx + 1}
                    </span>
                    <p className="text-sm font-black text-foreground font-mono truncate" title={item.sku}>
                      {item.sku}
                    </p>
                    <p className="text-xs text-foreground truncate mt-0.5" title={item.productName}>
                      {item.productName}
                    </p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-xs font-black uppercase px-2.5 py-1 rounded-full border flex items-center gap-1.5 flex-shrink-0',
                      badge.bg,
                      badge.text,
                      badge.border
                    )}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{badge.label}</span>
                  </Badge>
                </div>

                {/* Metrics Pill Grid */}
                <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-muted/50 border border-border text-center">
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-bold">Profit</span>
                    <p className={cn('text-xs font-black mt-0.5', isProfitPos ? 'text-emerald-600' : 'text-rose-600')}>
                      {formatINRWithDecimals(item.metrics.profit)}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-bold">Margin</span>
                    <p className="text-xs font-black text-foreground mt-0.5">
                      {item.metrics.profitMargin !== null ? `${item.metrics.profitMargin}%` : '—'}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-muted-foreground uppercase font-bold">Return + RTO</span>
                    <p className="text-xs font-black text-amber-600 mt-0.5">
                      {item.metrics.returnRate + item.metrics.rtoRate}%
                    </p>
                  </div>
                </div>

                {/* Primary Reason & Action */}
                <div className="space-y-1.5 pt-1">
                  <p className="text-xs font-medium text-foreground line-clamp-2">
                    <span className="font-bold text-foreground">Trigger: </span>
                    {item.primaryReason}
                  </p>
                  <div className="flex items-start gap-1.5 text-xs text-primary font-bold bg-primary/10 p-2 rounded-xl border border-primary/20">
                    <ArrowRight className="h-3.5 w-3.5 mt-0.5 flex-shrink-0" />
                    <span>{item.action}</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}

