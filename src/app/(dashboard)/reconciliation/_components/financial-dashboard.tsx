'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '@/lib/apiFetch';
import dynamic from 'next/dynamic';
import { PeriodFilter } from './period-filter';
import { FinancialKpiGrid } from './financial-kpi-grid';
import { FinancialBreakdown } from './financial-breakdown';
import { FinancialTable } from './financial-table';

// Chart sections (recharts) lazy-load — page ka pehla bundle halka,
// KPI cards turant dikhte hain, graph peeche se aa jata hai.
const ProfitLossChart = dynamic(
  () => import('./profit-loss-chart').then((m) => m.ProfitLossChart),
  { loading: () => null }
);
const MonthlyProfitChart = dynamic(
  () => import('./monthly-profit-chart').then((m) => m.MonthlyProfitChart),
  { loading: () => null }
);
const OrderPerformance = dynamic(
  () => import('./order-performance').then((m) => m.OrderPerformance),
  { loading: () => null }
);
const SkuAnalyticsSection = dynamic(
  () => import('./sku-analytics-section').then((m) => m.SkuAnalyticsSection),
  { loading: () => null }
);
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AlertCircle, RotateCcw, Inbox, UploadCloud } from 'lucide-react';
import { FinancialSummary, ReconciliationDateFilter } from '@/lib/reconciliation/types';
import { exportFinancialSummaryToCSV } from '@/lib/reconciliation/export-utils';
import type { ReconPlatform } from '@/lib/reconciliation/platform';

interface FinancialDashboardProps {
  accountId: string;
  platform?: ReconPlatform;
  refreshTrigger?: number; // Increment to trigger refresh from parent
  onSummaryChange?: (summary: FinancialSummary | null) => void;
  /** Opening period from a drilldown link (QA-06); default All Time. */
  initialFilter?: ReconciliationDateFilter;
}

export function FinancialDashboard({
  accountId,
  platform = 'Meesho',
  refreshTrigger,
  onSummaryChange,
  initialFilter,
}: FinancialDashboardProps) {
  const [summary, setSummary] = useState<FinancialSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<ReconciliationDateFilter>(initialFilter || { range: 'all' });
  const fetchSeqRef = useRef(0);
  const onSummaryChangeRef = useRef(onSummaryChange);
  onSummaryChangeRef.current = onSummaryChange;

  // Fetch financial summary from Phase 2A API
  const fetchFinancials = useCallback(async (activeFilter: ReconciliationDateFilter) => {
    if (!accountId) return;
    const seq = ++fetchSeqRef.current;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      if (activeFilter.range) params.set('range', activeFilter.range);
      if (activeFilter.month) params.set('month', activeFilter.month);
      if (activeFilter.year) params.set('year', activeFilter.year.toString());
      if (activeFilter.startDate) params.set('startDate', activeFilter.startDate);
      if (activeFilter.endDate) params.set('endDate', activeFilter.endDate);
      params.set('platform', platform);

      const res = await apiFetch(`/api/reconciliation/financials?${params.toString()}`, {
        headers: { 'x-account-id': accountId },
      });
      if (seq !== fetchSeqRef.current) return;
      if (!res.ok) {
        const errorData = await res.json().catch(() => ({}));
        throw new Error(errorData.message || 'Failed to fetch financial reconciliation data');
      }

      const data = await res.json();
      if (seq !== fetchSeqRef.current) return;
      const s = data.summary || null;
      setSummary(s);
      onSummaryChangeRef.current?.(s);
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('Financial Dashboard fetch error:', err);
      setError(err.message || 'Failed to communicate with reconciliation service.');
    } finally {
      if (seq === fetchSeqRef.current) setLoading(false);
    }
  }, [accountId, platform]);

  useEffect(() => {
    fetchFinancials(filter);
  }, [fetchFinancials, filter, refreshTrigger]);

  const handleFilterChange = (newFilter: ReconciliationDateFilter) => {
    setFilter(newFilter);
  };

  const handleRefresh = () => {
    fetchFinancials(filter);
  };

  return (
    <div className="space-y-6">
      {/* 1. Header & Period Filter */}
      <PeriodFilter
        platform={platform}
        currentFilter={filter}
        periodLabel={summary?.period?.label}
        onFilterChange={handleFilterChange}
        onRefresh={handleRefresh}
        onExport={summary ? () => exportFinancialSummaryToCSV(summary, summary?.period?.label || 'All Time') : undefined}
        loading={loading}
      />

      {/* 2. Error State */}
      {error && !loading && (
        <Card className="bg-rose-500/10 border-rose-500/40 rounded-[1.5rem] p-5 text-center shadow-sm">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-left">
              <div className="h-10 w-10 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-foreground">Error Loading Financial Overview</h4>
                <p className="text-xs text-rose-600 mt-0.5">{error}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              className="bg-rose-500/10 border-rose-400/30 text-rose-600 hover:bg-rose-500/20 hover:text-rose-600 text-xs font-bold rounded-full"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      )}

      {/* 3. Empty State Banner (When not loading, no error, but 0 total orders & 0 sales) */}
      {!loading && !error && summary && summary.orders.totalOrders === 0 && summary.totalSalesInvoice === 0 && (
        <Card className="bg-card border-border rounded-[1.5rem] p-6 text-center shadow-sm">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 text-left">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <Inbox className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-black text-sm text-foreground">No Reconciliation Data for this Period</h4>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Import {platform} Order, Payment, and Ads files above to generate the financial overview.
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

      {/* 4. Primary KPI Cards */}
      <FinancialKpiGrid summary={summary} loading={loading} platform={platform} />

      {/* 5. Profit / Loss Flow Chart */}
      <ProfitLossChart summary={summary} loading={loading} platform={platform} />

      {/* 5b. Month-wise Profit / Loss (tap a month to filter) */}
      <MonthlyProfitChart
        accountId={accountId}
        platform={platform}
        refreshTrigger={refreshTrigger}
        onMonthSelect={(month) => handleFilterChange({ month })}
      />

      {/* 6. Order Performance (Donut Chart & Status Breakdown Table) */}
      <div id="order-performance" className="scroll-mt-6">
        <div id="returns-rto" className="scroll-mt-6">
          <OrderPerformance
            platform={platform}
            orders={summary?.orders || null}
            averageOrderValue={summary?.averageOrderValue || 0}
            loading={loading}
          />
        </div>
      </div>

      {/* 7. Detailed Financial Cost Breakdown */}
      <FinancialBreakdown
        platform={platform}
        costs={summary?.costs || null}
        gstRate={summary?.gstRate || 0.18}
        gstInputAmount={summary?.gstInputAmount || 0}
        orderLevelWorkingSheetProfit={summary?.orderLevelWorkingSheetProfit || 0}
        a24NetCashflow={summary?.a24NetCashflow || 0}
        finalPayoutNetProfit={summary?.finalPayoutNetProfit || 0}
        loading={loading}
      />

      {/* 8. Detailed Auditable Financial Ledger Table */}
      <FinancialTable summary={summary} loading={loading} platform={platform} />

      {/* 9. PHASE 3: SKU Profitability & Financial Analytics */}
      <SkuAnalyticsSection
        accountId={accountId}
        platform={platform}
        filter={filter}
        refreshTrigger={refreshTrigger}
      />
    </div>
  );
}

