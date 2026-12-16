'use client';

import React from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  CartesianGrid,
  ReferenceLine,
} from 'recharts';
import { ShieldAlert } from 'lucide-react';
import { SkuDecisionRecommendation, DecisionState } from '@/lib/reconciliation/types';

interface FulfillmentRiskMatrixProps {
  decisions: SkuDecisionRecommendation[] | null;
  loading: boolean;
}

const DECISION_COLOR_MAP: Record<DecisionState, string> = {
  SCALE: '#10B981',
  HEALTHY: '#111111',
  MONITOR: '#ff5a1f',
  REVIEW: '#F59E0B',
  STOP: '#F43F5E',
};

export function FulfillmentRiskMatrix({ decisions, loading }: FulfillmentRiskMatrixProps) {
  if (loading || !decisions) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] p-6 space-y-4 shadow-sm">
        <Skeleton className="h-6 w-48 bg-muted/50" />
        <Skeleton className="h-64 w-full bg-muted/50" />
      </Card>
    );
  }

  const data = decisions.map((d) => ({
    sku: d.sku,
    productName: d.productName,
    returnRate: d.metrics.returnRate,
    rtoRate: d.metrics.rtoRate,
    orders: d.metrics.totalOrders,
    decision: d.decision,
    riskScore: d.riskScore,
    color: DECISION_COLOR_MAP[d.decision] || '#94A3B8',
  }));

  if (data.length === 0) {
    return (
      <Card className="bg-card border-border rounded-[1.5rem] p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div>
            <h4 className="text-sm font-black text-foreground">Fulfillment & Reverse Logistics Risk Matrix</h4>
            <p className="text-sm text-muted-foreground mt-0.5">
              No SKU records available to map fulfillment risk for this period.
            </p>
          </div>
        </div>
      </Card>
    );
  }

  return (
    <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm">
      <CardHeader className="pb-3 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
            <ShieldAlert className="h-5 w-5 text-rose-600" />
            <span>Fulfillment & Reverse Logistics Risk Matrix</span>
          </CardTitle>
          <p className="text-sm text-muted-foreground mt-0.5">
            Customer Return % (X-axis) vs Courier RTO % (Y-axis) with critical thresholds
          </p>
        </div>

        <div className="text-xs text-muted-foreground font-medium">
          Dotted lines mark critical leakage boundaries (20% Return / 25% RTO)
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-6">
        <div className="h-[280px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <ScatterChart margin={{ top: 20, right: 20, bottom: 25, left: 15 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(17,17,17,0.06)" />
              {/* Critical threshold lines */}
              <ReferenceLine x={20} stroke="#F59E0B" strokeDasharray="3 3" />
              <ReferenceLine y={25} stroke="#F43F5E" strokeDasharray="3 3" />
              <XAxis
                type="number"
                dataKey="returnRate"
                name="Return Rate"
                unit="%"
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#71717a', fontSize: 11, fontWeight: 600 }}
              />
              <YAxis
                type="number"
                dataKey="rtoRate"
                name="RTO Rate"
                unit="%"
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#71717a', fontSize: 11, fontWeight: 600 }}
              />
              <ZAxis range={[60, 240]} />
              <Tooltip
                cursor={{ strokeDasharray: '3 3' }}
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const d = payload[0].payload;
                    return (
                      <div className="bg-card text-foreground p-3 rounded-xl border border-border text-xs shadow-xl space-y-1">
                        <p className="font-bold text-foreground font-mono">{d.sku}</p>
                        <p className="text-foreground text-[11px] truncate max-w-[200px]">{d.productName}</p>
                        <p className="text-foreground">
                          Decision: <span className="font-black" style={{ color: d.color }}>{d.decision}</span>
                        </p>
                        <p className="text-foreground">
                          Risk Score: <span className="font-black text-rose-600">{d.riskScore}/100</span>
                        </p>
                        <p className="text-foreground">
                          Customer Return: <span className="font-black text-amber-600">{d.returnRate}%</span>
                        </p>
                        <p className="text-foreground">
                          Courier RTO: <span className="font-black text-rose-600">{d.rtoRate}%</span>
                        </p>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Scatter isAnimationActive animationDuration={1100} animationEasing="ease-out" name="SKU Risks" data={data}>
                {data.map((entry, index) => (
                  <Cell
                    key={`risk-cell-${index}`}
                    fill={entry.color}
                    stroke="rgba(255,255,255,0.4)"
                    strokeWidth={1}
                  />
                ))}
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

