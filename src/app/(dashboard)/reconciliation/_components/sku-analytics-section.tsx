'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '@/lib/apiFetch';
import type { ReconPlatform } from '@/lib/reconciliation/platform';
import { SkuRankingCards } from './sku-ranking-cards';
import { BusinessIntelligence } from './business-intelligence';
import { DailyFinancialChart } from './daily-financial-chart';
import { ReturnRtoAnalysis } from './return-rto-analysis';
import { LossConcentration } from './loss-concentration';
import { SkuTable } from './sku-table';
import { TopTenTables } from './top-ten-tables';
import { Card, CardContent } from '@/components/ui/card';
import { ShowHideToggle } from './show-hide-toggle';
import { Button } from '@/components/ui/button';
import { AlertCircle, RotateCcw, BarChart2, Inbox, UploadCloud, Download } from 'lucide-react';
import { exportSkuAnalyticsToCSV } from '@/lib/reconciliation/export-utils';
import {
  ReconciliationDateFilter,
  SkuProfitabilityMetric,
  SkuRankings,
  DailyFinancialMetric,
  LossConcentrationItem,
  TopReturnRtoItem,
  TopPerformingProductItem,
} from '@/lib/reconciliation/types';

interface SkuAnalyticsSectionProps {
  accountId: string;
  platform?: ReconPlatform;
  filter: ReconciliationDateFilter;
  refreshTrigger?: number;
}

export function SkuAnalyticsSection({
  accountId,
  platform = 'Meesho',
  filter,
  refreshTrigger,
}: SkuAnalyticsSectionProps) {
  const [skus, setSkus] = useState<SkuProfitabilityMetric[]>([]);
  const [rankings, setRankings] = useState<SkuRankings | null>(null);
  const [lossConcentration, setLossConcentration] = useState<LossConcentrationItem[]>([]);
  const [dailyTrends, setDailyTrends] = useState<DailyFinancialMetric[]>([]);
  const [topReturnsRto, setTopReturnsRto] = useState<{
    combined: TopReturnRtoItem[];
    returnsOnly: TopReturnRtoItem[];
    rtoOnly: TopReturnRtoItem[];
  } | undefined>(undefined);
  const [topPerformingProducts, setTopPerformingProducts] = useState<TopPerformingProductItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [showSection, setShowSection] = useState(false);

  const fetchSkuAnalytics = useCallback(async () => {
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

      const res = await apiFetch(`/api/reconciliation/sku-analytics?${params.toString()}`, {
        headers: { 'x-account-id': accountId },
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.message || 'Failed to fetch SKU analytics data');
      }

      const data = await res.json();
      setSkus(data.skus || []);
      setRankings(data.rankings || null);
      setLossConcentration(data.lossConcentration || []);
      setDailyTrends(data.dailyTrends || []);
      setTopReturnsRto(data.topReturnsRto);
      setTopPerformingProducts(data.topPerformingProducts || []);
    } catch (err: any) {
      console.error('SKU analytics fetch error:', err);
      setError(err.message || 'Failed to communicate with SKU analytics service.');
    } finally {
      setLoading(false);
    }
  }, [accountId, filter, platform]);

  useEffect(() => {
    fetchSkuAnalytics();
  }, [fetchSkuAnalytics, refreshTrigger]);

  const handleRetry = () => {
    fetchSkuAnalytics();
  };

  return (
    <div className="space-y-6 pt-2">
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-border">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <BarChart2 className="h-6 w-6 text-primary" />
            <span>SKU Profitability & Financial Analytics</span>
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Unit economics, catalog profit concentration, daily trends & loss drivers
          </p>
        </div>

        <div className="flex items-center gap-2">
        <ShowHideToggle open={showSection} onToggle={() => setShowSection((v) => !v)} label="SKU Profitability and Financial Analytics" />
        {skus.length > 0 && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => exportSkuAnalyticsToCSV(skus, filter.range || 'Custom')}
            className="bg-primary/10 border-primary/30 hover:bg-primary/10 text-primary h-8 px-3 rounded-full font-bold text-xs"
            title="Export SKU Analytics as CSV"
          >
            <Download className="h-3.5 w-3.5 mr-1.5 text-primary" />
            <span>Export SKUs CSV</span>
          </Button>
        )}
        </div>
      </div>

      {showSection && (
      <>

      {/* Error State */}
      {error && !loading && (
        <Card className="bg-rose-500/10 border-rose-500/40 rounded-[1.5rem] p-5 shadow-sm">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-foreground">Error Loading SKU Analytics</h4>
                <p className="text-xs text-rose-600 mt-0.5">{error}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRetry}
              className="bg-rose-500/10 border-rose-400/30 text-rose-600 hover:bg-rose-500/20 hover:text-rose-600 text-xs font-bold rounded-full"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Retry
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Empty State Banner (if no SKUs exist) */}
      {!loading && !error && skus.length === 0 && (
        <Card className="bg-card border-border rounded-[1.5rem] p-6 text-center shadow-sm">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 text-left">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <Inbox className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-black text-sm text-foreground">No SKU Analytics Available for this Period</h4>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Upload {platform} Orders, Payments and Ads files to generate profitability analytics.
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

      {/* 1. Top & Worst SKU Cards */}
      <SkuRankingCards rankings={rankings} loading={loading} />

      {/* 2. PHASE 4: Business Intelligence & Scaling Decisions */}
      <BusinessIntelligence
        accountId={accountId}
        platform={platform}
        filter={filter}
        refreshTrigger={refreshTrigger}
      />

      {/* 3. Daily Financial Trends (Revenue & Profit/Loss) */}
      <DailyFinancialChart dailyTrends={dailyTrends} loading={loading} />

      {/* 4. Return & RTO Fulfillment Benchmarking */}
      <ReturnRtoAnalysis skus={skus} loading={loading} />

      {/* 5. Excel Parity: Top 10 Performing & Top 10 Returns/RTO Leaderboards */}
      <TopTenTables
        topPerformingProducts={topPerformingProducts}
        topReturnsRto={topReturnsRto}
        loading={loading}
      />

      {/* 6. Loss & Deduction Concentration */}
      <LossConcentration lossConcentration={lossConcentration} loading={loading} />

      {/* 5. Detailed SKU Performance Master Table */}
      <SkuTable skus={skus} loading={loading} />
      </>
      )}
    </div>
  );
}

