'use client';

import { FilterSelect } from "@/components/ui/filter-select";

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useToast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/apiFetch';
import { resolveActiveAccount, getStoredAccountId, ACTIVE_ACCOUNT_CHANGED_EVENT } from '@/lib/account';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  RotateCcw,
  Download,
  AlertCircle,
  Inbox,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ReconciliationDateFilter, SkuProfitabilityMetric } from '@/lib/reconciliation/types';
import { DecisionEngineSummary } from '@/lib/reconciliation/decision-engine';
import { BusinessIntelligence } from '../dashboard/components/business-intelligence';
import { ManagementReportResult } from '@/lib/analytics/reports-engine';
import { exportManagementReportToCSV } from '@/lib/analytics/export-reports-utils';

// Management Intelligence Components (Phase 4 trim: 4 cards visible;
// the other 6 report components are hidden — files kept in repo)
import { CostWaterfall } from './components/cost-waterfall';
import { SettlementIntelligenceCard } from './components/settlement-intelligence-card';
import { MarginTrapsTable } from './components/margin-traps-table';
import { ReturnRtoDamage } from './components/return-rto-damage';

export default function AnalyticsReportsPage() {
  const { toast } = useToast();
  const [isMounted, setIsMounted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Account Context
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [activeAccountName, setActiveAccountName] = useState<string>('Rehanza');

  // Report Dataset
  const [report, setReport] = useState<ManagementReportResult | null>(null);

  // Business Intelligence (moved from Dashboard, Phase 2)
  const [decisionSummary, setDecisionSummary] = useState<DecisionEngineSummary | null>(null);
  const [topProfitSku, setTopProfitSku] = useState<SkuProfitabilityMetric | null>(null);
  const [worstProfitSku, setWorstProfitSku] = useState<SkuProfitabilityMetric | null>(null);
  // BI must never read as "healthy" on missing/failed data (R-01):
  // loading / ready / empty (0 SKUs in scope) / unavailable (fetch failed).
  const [biState, setBiState] = useState<'loading' | 'ready' | 'empty' | 'unavailable'>('loading');
  const [biPartial, setBiPartial] = useState(false);

  // Date Filter State — Default to 'all' to align with verified accounting batches
  const [filter, setFilter] = useState<ReconciliationDateFilter>({ range: 'all' });
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [platformFilter, setPlatformFilter] = useState<string>('all');
  const [accounts, setAccounts] = useState<{id:string;name:string}[]>([]);

  const reportSeqRef = useRef(0);

  // Fetch Management Report from Backend Engine
  const fetchReportData = useCallback(
    async (targetAccountId?: string, activeFilter?: ReconciliationDateFilter, scope?: {account?: string; platform?: string}) => {
      const accId = targetAccountId || activeAccountId || getStoredAccountId();
      if (!accId) {
        setLoading(false);
        return;
      }
      const seq = ++reportSeqRef.current;
      const current = () => seq === reportSeqRef.current;

      setLoading(true);
      setError(null);

      const f = activeFilter || filter;
      const params = new URLSearchParams();
      if (f.range) params.set('range', f.range);
      if (f.month) params.set('month', f.month);
      if (f.year) params.set('year', f.year.toString());
      if (f.startDate) params.set('startDate', f.startDate);
      if (f.endDate) params.set('endDate', f.endDate);
      params.set('account', scope?.account ?? accountFilter);
      params.set('platform', scope?.platform ?? platformFilter);

      // Business Intelligence data — SAME canonical account/platform/range
      // scope as the management report (R-01): account=all means both
      // canonical shops, platform=all means every platform. The header
      // account alone must not shrink BI to one account + Meesho.
      const qs = params.toString() ? `?${params.toString()}` : '';
      const biHeaders = { 'x-account-id': accId };
      setBiState('loading');
      setBiPartial(false);
      setDecisionSummary(null);
      setTopProfitSku(null);
      setWorstProfitSku(null);
      Promise.allSettled([
        apiFetch(`/api/reconciliation/decision-engine${qs}`, { headers: biHeaders }),
        apiFetch(`/api/reconciliation/sku-analytics${qs}`, { headers: biHeaders }),
      ]).then(async ([decRes, skuRes]) => {
        if (!current()) return;
        try {
          if (decRes.status !== 'fulfilled' || !decRes.value.ok) throw new Error('decision-engine failed');
          if (skuRes.status !== 'fulfilled' || !skuRes.value.ok) throw new Error('sku-analytics failed');
          const dec = await decRes.value.json();
          const sku = await skuRes.value.json();
          if (!current()) return;
          if (!dec.success || !dec.summary || !sku.success) throw new Error('BI payload unsuccessful');
          setDecisionSummary(dec.summary);
          setTopProfitSku(sku.rankings?.topProfitSku || null);
          setWorstProfitSku(sku.rankings?.worstProfitSku || null);
          setBiPartial(Boolean(dec.completeness?.partial || sku.completeness?.partial));
          setBiState(dec.summary.totalSkus > 0 ? 'ready' : 'empty');
        } catch (e) {
          if (!current()) return;
          console.error('Business Intelligence fetch error:', e);
          setDecisionSummary(null);
          setTopProfitSku(null);
          setWorstProfitSku(null);
          setBiPartial(false);
          setBiState('unavailable');
        }
      });

      try {
        const res = await apiFetch(`/api/analytics?${params.toString()}`, {
          headers: { 'x-account-id': accId },
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.message || 'Failed to fetch management analytics report');
        }

        const data = await res.json();
        if (!current()) return;
        if (data.report) {
          setReport(data.report);
        } else {
          throw new Error('Analytics payload format unexpected');
        }
      } catch (err: any) {
        if (!current()) return;
        console.error('Reports fetch error:', err);
        setError(err.message || 'Failed to generate management report');
        toast({
          variant: 'destructive',
          title: 'Report Unavailable',
          description: err.message || 'Unable to load report for selected period.',
        });
      } finally {
        if (current()) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [activeAccountId, filter, toast, accountFilter, platformFilter]
  );

  // Eager Account Resolution
  useEffect(() => {
    setIsMounted(true);

    async function initAccount() {
      const resolved = await resolveActiveAccount();
      if (resolved?.id) {
        setActiveAccountId(resolved.id);
        setActiveAccountName(resolved.name || 'Rehanza');
        fetchReportData(resolved.id);
      } else {
        setLoading(false);
      }
    }
    initAccount();
    apiFetch('/api/accounts').then(r => r.json()).then(j => { if (j?.data) setAccounts(j.data.filter((a: any) => !a.unmapped)); }).catch(() => {});

    const handleAccountChange = (e: any) => {
      const freshId = e?.detail?.id || getStoredAccountId();
      const freshName = e?.detail?.name || 'Rehanza';
      if (freshId && freshId !== activeAccountId) {
        setActiveAccountId(freshId);
        setActiveAccountName(freshName);
        fetchReportData(freshId);
      }
    };

    window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
    return () => window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
  }, []);

  // Handle Filter Change
  const handleRangeSelect = (preset: 'all' | '7d' | '30d' | '90d') => {
    const newFilter: ReconciliationDateFilter = { range: preset };
    setFilter(newFilter);
    fetchReportData(activeAccountId || undefined, newFilter);
  };

  const handleAccountFilter = (v: string) => { setAccountFilter(v); fetchReportData(activeAccountId || undefined, filter, { account: v }); };
  const handlePlatformFilter = (v: string) => { setPlatformFilter(v); fetchReportData(activeAccountId || undefined, filter, { platform: v }); };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchReportData();
  };

  const handleExport = () => {
    if (!report) return;
    exportManagementReportToCSV(report, `Management-Report-${report.period.label.replace(/\s+/g, '_')}.csv`);
    toast({
      title: 'Report Exported',
      description: `CSV file downloaded for ${report.period.label}.`,
    });
  };

  if (!isMounted) return null;

  return (
    <div className="relative space-y-6 p-4 sm:p-6 max-w-[1600px] mx-auto w-full overflow-x-hidden min-w-0">
      {/* 1. Header Toolbar */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Reports</h1>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
          {activeAccountId && (
            <Badge
              variant="outline"
              className="h-7 px-3 rounded-full border border-primary/30 bg-primary/10 font-semibold text-xs text-primary"
            >
              Account: {activeAccountName}
            </Badge>
          )}
          <Badge
            variant="outline"
            className="h-7 px-3 rounded-full border border-emerald-500/30 bg-emerald-500/10 font-semibold text-xs text-emerald-600"
          >
            {platformFilter === 'all' ? 'All platforms' : platformFilter} · {accountFilter === 'all' ? 'Both accounts' : (accounts.find(a => a.id === accountFilter)?.name || 'Selected account')}
          </Badge>
          {report?.completeness?.partial && (
            <Badge
              variant="outline"
              className="h-7 px-3 rounded-full border border-amber-500/40 bg-amber-500/10 font-semibold text-xs text-amber-700"
            >
              Partial data — {report.completeness.failedSlices} of {report.completeness.totalSlices} slices failed
            </Badge>
          )}
          </div>
        </div>

        {/* Action Buttons & Period Pills */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto justify-start lg:justify-end">
          <FilterSelect label="Account" className="sm:w-44" value={accountFilter} onChange={handleAccountFilter}
            options={[{value:'all',label:'Both accounts'}, ...accounts.map(a => ({value:a.id,label:a.name}))]} />
          <FilterSelect label="Platform" className="sm:w-44" value={platformFilter} onChange={handlePlatformFilter}
            options={[{value:'all',label:'All platforms'},{value:'Meesho',label:'Meesho'},{value:'Flipkart',label:'Flipkart'},{value:'Amazon',label:'Amazon'},{value:'Myntra',label:'Myntra'}]} />
          <FilterSelect label="Date range" className="sm:w-44" value={filter.range === '7d' ? '7d' : filter.range === '30d' ? '30d' : filter.range === '90d' ? '90d' : 'all'} onChange={handleRangeSelect}
            options={[{value:'all',label:'All Time'},{value:'7d',label:'7 Days'},{value:'30d',label:'30 Days'},{value:'90d',label:'90 Days'}]} />

          {/* Refresh Button */}
          <Button
            onClick={handleRefresh}
            disabled={loading || refreshing}
            size="sm"
            variant="outline"
            className="h-9 px-4 text-xs font-semibold"
            title="Refresh Report"
          >
            <RotateCcw className={cn('h-3.5 w-3.5', (loading || refreshing) && 'animate-spin')} />
            <span className="text-xs font-semibold hidden sm:inline">Refresh</span>
          </Button>

          {/* Export CSV Button */}
          <Button
            onClick={handleExport}
            disabled={loading || !report}
            size="sm"
            className="h-9 px-4 text-xs font-semibold"
            title="Export CSV Report"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="text-xs font-bold">Export CSV</span>
          </Button>
        </div>
      </div>

      {/* Account Verification Warning if missing */}
      {!activeAccountId && (
        <Card className="p-8 text-center">
          <CardContent className="p-0 flex flex-col items-center justify-center space-y-2">
            <AlertCircle className="h-8 w-8 text-amber-600" />
            <h3 className="font-bold text-base text-foreground">No Active Account Selected</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              Please select an active account in the top navigation bar to generate the management report.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Error Card */}
      {error && !loading && (
        <Card className="border-rose-500/30 bg-rose-500/5 p-5 text-center">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-left">
              <div className="h-10 w-10 rounded-full bg-rose-500/10 text-rose-600 flex items-center justify-center flex-shrink-0">
                <AlertCircle className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-sm text-foreground">Error Generating Management Report</h4>
                <p className="text-xs text-rose-600 mt-0.5">{error}</p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              className="border-rose-500/30 bg-card text-rose-600 text-xs font-semibold hover:bg-rose-500/10"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
              Try Again
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Empty State Banner when 0 records exist in filtered period */}
      {!loading && !error && report && report.summaryParity.totalOrders === 0 && (
        <Card className="p-6 text-center">
          <CardContent className="p-0 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 text-left">
              <div className="h-10 w-10 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-600 shrink-0">
                <Inbox className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-semibold text-sm text-foreground">No Transactions in Selected Window</h4>
                <p className="text-xs text-foreground mt-0.5">
                  No transactions in this period. Switch filter to &quot;All Time&quot; to see the latest available reconciliation batch.
                </p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              onClick={() => handleRangeSelect('all')}
              className="text-xs font-semibold px-4"
            >
              Switch to All Time
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Active Management Reporting Suite */}
      {activeAccountId && (
        <div className="space-y-6 w-full max-w-full min-w-0">
          {/* Business Intelligence (moved from Dashboard, Phase 2) */}
          <section className="space-y-3 w-full max-w-full min-w-0">
            <div className="space-y-0.5">
              <h2 className="font-headline text-xl font-black tracking-tight text-foreground">
                Business Intelligence
              </h2>
              <p className="text-xs font-medium text-muted-foreground">
                SKU opportunities, risks and profitability for the selected period.
              </p>
            </div>
            <BusinessIntelligence
              decisionSummary={decisionSummary}
              topProfitSku={topProfitSku}
              worstProfitSku={worstProfitSku}
              loading={loading}
              state={biState}
              partial={biPartial}
              periodLabel={report?.period.label || 'All Available Data'}
            />
          </section>

          {/* SECTION 1: Value Chain Economics & Accounting Waterfall */}
          <section className="space-y-3 w-full max-w-full min-w-0">
            <div className="min-w-0 max-w-full">
              <CostWaterfall
                steps={report?.costWaterfall || null}
                loading={loading}
              />
            </div>
          </section>

          {/* SECTION 2: Settlement Realization */}
          <section className="space-y-3 w-full max-w-full min-w-0">
            <div className="min-w-0 max-w-full">
              <SettlementIntelligenceCard
                intelligence={report?.settlementIntelligence || null}
                loading={loading}
              />
            </div>
          </section>

          {/* SECTION 3: Margin Traps & Return/RTO Impact Diagnostic */}
          <section className="space-y-6 w-full max-w-full min-w-0">
            <div className="min-w-0 max-w-full">
              <MarginTrapsTable
                marginTraps={report?.marginTraps || null}
                loading={loading}
              />
            </div>

            <div className="min-w-0 max-w-full">
              <ReturnRtoDamage
                report={report?.returnRtoDamage || null}
                loading={loading}
              />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
