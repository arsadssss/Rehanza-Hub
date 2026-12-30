'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiFetch';
import type { ReconPlatform } from '@/lib/reconciliation/platform';
import { DecisionSummary } from './decision-summary';
import { PriorityActions } from './priority-actions';
import { ProfitabilityMatrix } from './profitability-matrix';
import { FulfillmentRiskMatrix } from './fulfillment-risk-matrix';
import { DecisionTable } from './decision-table';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle, RotateCcw, Sparkles, Inbox, UploadCloud, Download } from 'lucide-react';
import { exportDecisionEngineToCSV } from '@/lib/reconciliation/export-utils';
import {
  ReconciliationDateFilter,
  DecisionState,
  DecisionEngineSummary,
  SkuDecisionRecommendation,
} from '@/lib/reconciliation/types';

interface BusinessIntelligenceProps {
  accountId: string;
  platform?: ReconPlatform;
  filter: ReconciliationDateFilter;
  refreshTrigger?: number;
}

export function BusinessIntelligence({
  accountId,
  platform = 'Meesho',
  filter,
  refreshTrigger,
}: BusinessIntelligenceProps) {
  const [summary, setSummary] = useState<DecisionEngineSummary | null>(null);
  const [decisions, setDecisions] = useState<SkuDecisionRecommendation[]>([]);
  const [priorityActions, setPriorityActions] = useState<SkuDecisionRecommendation[]>([]);
  const [selectedFilter, setSelectedFilter] = useState<DecisionState | 'ALL'>('ALL');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDecisions = useCallback(async () => {
    if (!accountId) return;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (filter.range) params.set('range', filter.range);
      if (filter.month) params.set('month', filter.month);
      if (filter.year) params.set('year', filter.year.toString());
      if (filter.startDate) params.set('startDate', filter.startDate);
      if (filter.endDate) params.set('endDate', filter.endDate);
      params.set('platform', platform);

      const res = await apiFetch(`/api/reconciliation/decision-engine?${params.toString()}`, {
        headers: { 'x-account-id': accountId },
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || 'Failed to fetch decision engine recommendations');
      }

      const data = await res.json();
      setSummary(data.summary || null);
      setDecisions(data.decisions || []);
      setPriorityActions(data.priorityActions || []);
    } catch (err: any) {
      console.error('Decision engine fetch error:', err);
      setError(err.message || 'Failed to communicate with Business Intelligence service.');
    } finally {
      setLoading(false);
    }
  }, [accountId, filter, platform]);

  useEffect(() => {
    fetchDecisions();
  }, [fetchDecisions, refreshTrigger]);

  return (
    <div className="space-y-6 pt-2">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            <span>Business Intelligence & Scaling Decisions</span>
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Actionable recommendations from your reconciliation data
          </p>
        </div>

        {decisions.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => exportDecisionEngineToCSV(decisions, filter.range || 'Custom')}
            className="bg-primary/10 border-primary/30 hover:bg-primary/10 text-primary h-8 px-3 rounded-full font-bold text-xs"
            title="Export Decision Engine Recommendations as CSV"
          >
            <Download className="h-3.5 w-3.5 mr-1.5 text-primary" />
            <span>Export Decisions CSV</span>
          </Button>
        )}
      </div>

      {/* Error State */}
      {error && !loading && (
        <Card className="bg-rose-500/10 border-rose-500/40 rounded-[1.5rem] p-5 shadow-sm">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-foreground">Error Loading Scaling Intelligence</h4>
                <p className="text-xs text-rose-600 mt-0.5">{error}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={fetchDecisions}
              className="bg-rose-500/10 border-rose-400/30 text-rose-600 hover:bg-rose-500/20 hover:text-rose-600 text-xs font-bold rounded-full"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Empty State Banner (if no SKUs exist) */}
      {!loading && !error && decisions.length === 0 && (
        <Card className="bg-card border-border rounded-[1.5rem] p-6 text-center shadow-sm">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 text-left">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <Inbox className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-black text-sm text-foreground">No Decision Recommendations for this Period</h4>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Upload {platform} Orders, Payments and Ads files to generate AI-free explainable decision intelligence.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs text-primary font-bold bg-primary/10 px-3 py-1.5 rounded-full border border-primary/20">
              <UploadCloud className="h-4 w-4" />
              <span>Use the Import Section Above</span>
            </div>
          </CardContent>
        </Card>
      )}

      {/* 1. Decision Summary Cards & Key Highlights */}
      <DecisionSummary
        summary={summary}
        selectedFilter={selectedFilter}
        onSelectFilter={setSelectedFilter}
        loading={loading}
      />

      {/* 2. Priority Operational Actions */}
      <PriorityActions priorityActions={priorityActions} loading={loading} />

      {/* 3. Visual Matrixes (Profitability & Fulfillment Risk) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <ProfitabilityMatrix decisions={decisions} loading={loading} />
        <FulfillmentRiskMatrix decisions={decisions} loading={loading} />
      </div>

      {/* 4. Master Decision Table */}
      <DecisionTable
        decisions={decisions}
        selectedDecisionFilter={selectedFilter}
        onSelectDecisionFilter={setSelectedFilter}
        loading={loading}
      />
    </div>
  );
}

