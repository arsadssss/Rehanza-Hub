'use client';

import { FilterSelect } from "@/components/ui/filter-select";

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  AlertCircle,
  FileSpreadsheet,
  RotateCcw,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { ImportMeeshoDialog } from '@/app/(dashboard)/reconciliation/_components/import-meesho-dialog';
import { ImportHistory, UploadRecord } from '@/app/(dashboard)/reconciliation/_components/import-history';
import { SkuCostMaster } from '@/app/(dashboard)/reconciliation/_components/sku-cost-master';
import { FinancialDashboard } from '@/app/(dashboard)/reconciliation/_components/financial-dashboard';
import { ProfitLossSection } from '@/app/(dashboard)/reconciliation/_components/profit-loss-section';
import { ResetReconciliationDialog } from '@/app/(dashboard)/reconciliation/_components/reset-reconciliation-dialog';
import { cn } from '@/lib/utils';
import { apiFetch, clearApiFetchCache } from '@/lib/apiFetch';
import { resolveActiveAccount, setStoredAccount } from '@/lib/account';
import { formatINRWithDecimals } from '@/lib/format';
import {
  RECON_PLATFORMS,
  type ReconPlatform,
} from '@/lib/reconciliation/platform';

export function ReconciliationContent() {
  const { toast } = useToast();
  // QA-06 drilldown scope: ?account=<id|all>&platform=<name|all>&startDate=&endDate=
  const searchParams = useSearchParams();
  const scopeAccount = searchParams.get('account');
  const scopePlatform = searchParams.get('platform');
  const scopeStart = searchParams.get('startDate');
  const scopeEnd = searchParams.get('endDate');
  const validDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
  const scopeFrom = validDate(scopeStart);
  const scopeTo = validDate(scopeEnd);
  const hasScope = Boolean(scopeAccount || scopePlatform || scopeFrom || scopeTo);
  const [isMounted, setIsMounted] = useState(false);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [activeAccountName, setActiveAccountName] = useState<string>('Rehanza');
  const [uploads, setUploads] = useState<UploadRecord[]>([]);
  const [loadingUploads, setLoadingUploads] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [financialRefreshTrigger, setFinancialRefreshTrigger] = useState(0);
  const [skuMasterRefreshTrigger, setSkuMasterRefreshTrigger] = useState(0);
  const [netProfit, setNetProfit] = useState<number | null>(null);
  const [pendingCostSkus, setPendingCostSkus] = useState<number>(0);
  const [netProfitLoading, setNetProfitLoading] = useState<boolean>(true);
  const [accounts, setAccounts] = useState<{ id: string; name: string }[]>([]);
  const [platform, setPlatform] = useState<ReconPlatform>(
    scopePlatform && (RECON_PLATFORMS as readonly string[]).includes(scopePlatform)
      ? (scopePlatform as ReconPlatform)
      : 'Meesho'
  );
  const accountTouchedRef = useRef(false);
  const headerSeqRef = useRef(0);
  const uploadsSeqRef = useRef(0);

  // Fetch initial net profit for header
  const fetchHeaderNetProfit = useCallback(async () => {
    if (!activeAccountId) {
      setNetProfit(null);
      setNetProfitLoading(false);
      return;
    }
    const seq = ++headerSeqRef.current;
    setNetProfitLoading(true);
    try {
      // URL FinancialDashboard ke default (range=all) jaisa rakho taaki
      // apiFetch cache/in-flight dedupe se ek hi calculation chale —
      // pehle header aur dashboard dono alag URL se poora hisab chalate the.
      const res = await apiFetch(`/api/reconciliation/financials?range=all&platform=${platform}`, {
        headers: { 'x-account-id': activeAccountId },
      });
      if (res.ok && seq === headerSeqRef.current) {
        const data = await res.json();
        if (seq === headerSeqRef.current) {
          setNetProfit(data.summary?.finalPayoutNetProfit ?? 0);
          setPendingCostSkus(data.summary?.pendingCost?.skuCount ?? 0);
        }
      }
    } catch {
      // ignore
    } finally {
      if (seq === headerSeqRef.current) setNetProfitLoading(false);
    }
  }, [activeAccountId, platform]);

  useEffect(() => {
    fetchHeaderNetProfit();
  }, [fetchHeaderNetProfit, financialRefreshTrigger]);

  // Eager account detection & resolution
  useEffect(() => {
    setIsMounted(true);

    async function initAccount() {
      const acc = await resolveActiveAccount();
      if (acc?.id) {
        setActiveAccountId(acc.id);
        setActiveAccountName(acc.name || 'Rehanza');
      }
      // Account selector ke liye dono account — sirf Shop aur Lifestyle.
      try {
        const res = await apiFetch('/api/accounts');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) {
            const list = json.data
              .filter((a: any) => !a.unmapped)
              .map((a: any) => ({ id: String(a.id), name: String(a.label || a.name) }));
            setAccounts(list);
            // QA-06: a drilldown naming one account opens that account
            // here (not persisted as the global selection).
            if (scopeAccount && scopeAccount !== 'all') {
              const scoped = list.find((a: { id: string; name: string }) => a.id === scopeAccount);
              if (scoped) {
                setActiveAccountId(scoped.id);
                setActiveAccountName(scoped.name);
              }
            }
            // Keep the account Sir selected globally. Opening Reconciliation
            // must not silently switch Finance Overview to another account.
          }
        }
      } catch {
        // selector nahi aaya to purana badge hi rahega
      }
    }
    initAccount();

    const handleAccountInit = (e: any) => {
      const freshId = e?.detail?.id || sessionStorage.getItem('active_account');
      const freshName = e?.detail?.name || sessionStorage.getItem('active_account_name') || 'Rehanza';
      if (freshId) {
        setActiveAccountId(freshId);
        setActiveAccountName(freshName);
      }
    };

    window.addEventListener('active-account-changed', handleAccountInit);
    return () => window.removeEventListener('active-account-changed', handleAccountInit);
  }, []);

  // Fetch upload history
  const fetchUploads = useCallback(async () => {
    if (!activeAccountId) return;
    const seq = ++uploadsSeqRef.current;
    try {
      const res = await apiFetch(`/api/reconciliation/uploads?limit=25&offset=0&platform=${platform}`, {
        headers: { 'x-account-id': activeAccountId },
      });
      if (res.ok && seq === uploadsSeqRef.current) {
        const data = await res.json();
        if (seq === uploadsSeqRef.current) setUploads(data.uploads || []);
      }
    } catch (error: any) {
      console.error('Failed to fetch uploads:', error);
    } finally {
      if (seq === uploadsSeqRef.current) setLoadingUploads(false);
    }
  }, [activeAccountId, platform]);

  useEffect(() => {
    if (activeAccountId) {
      fetchUploads();
    }
  }, [activeAccountId, fetchUploads]);

  const handleUploadComplete = () => {
    clearApiFetchCache();
    fetchUploads();
    setSkuMasterRefreshTrigger((prev) => prev + 1);
    setFinancialRefreshTrigger((prev) => prev + 1);
  };

  const handleCostConfigured = () => {
    clearApiFetchCache();
    setFinancialRefreshTrigger((prev) => prev + 1);
  };

  const handleGlobalRefresh = () => {
    clearApiFetchCache();
    setRefreshing(true);
    Promise.all([
      fetchUploads(),
      new Promise((resolve) => {
        setSkuMasterRefreshTrigger((prev) => prev + 1);
        setFinancialRefreshTrigger((prev) => prev + 1);
        setTimeout(resolve, 600);
      }),
    ]).finally(() => {
      setRefreshing(false);
      toast({
        title: 'Reconciliation Refreshed',
        description: 'Latest ingestion status, SKU costs and financial metrics updated.',
      });
    });
  };

  // DB me Shop ka naam sirf "Rehanza" hai — dikhane ke liye poora naam.
  const accountLabel = (name: string) =>
    name.trim().toLowerCase() === 'rehanza' ? 'Rehanza Shop' : name;

  const handleAccountSwitch = (acc: { id: string; name: string }) => {
    accountTouchedRef.current = true;
    if (acc.id === activeAccountId) return;
    setStoredAccount(acc);
    setActiveAccountId(acc.id);
    setActiveAccountName(acc.name);
    setUploads([]);
    setLoadingUploads(true);
    setNetProfit(null);
    setSkuMasterRefreshTrigger((prev) => prev + 1);
    setFinancialRefreshTrigger((prev) => prev + 1);
  };

  const handlePlatformSwitch = (next: ReconPlatform) => {
    if (next === platform) return;
    setPlatform(next);
    setUploads([]);
    setLoadingUploads(true);
    setNetProfit(null);
    setSkuMasterRefreshTrigger((prev) => prev + 1);
    setFinancialRefreshTrigger((prev) => prev + 1);
  };

  // Header badge hamesha All Time net profit dikhata hai (selected
  // platform + account). Period filter badalne par badge nahi badalta,
  // warna Sir ko lagta hai all-time profit badal gaya.
  const handleSummaryChange = useCallback((_s: any) => {}, []);

  const handleResetComplete = () => {
    clearApiFetchCache();
    fetchUploads();
    setSkuMasterRefreshTrigger((prev) => prev + 1);
    setFinancialRefreshTrigger((prev) => prev + 1);
  };

  const engineStatus: 'active' | 'processing' | 'error' = (refreshing || (netProfitLoading && netProfit === null))
    ? 'processing'
    : !activeAccountId
    ? 'error'
    : 'active';

  if (!isMounted) return null;

  return (
    <div className="relative space-y-6 px-4 sm:px-6 lg:px-8 py-6 max-w-[1600px] mx-auto">
      {/* 1. Page Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-4 border-b border-border">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
              <span className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                <FileSpreadsheet className="h-5 w-5" />
              </span>
              <span>Reconciliation</span>
            </h2>
            <p className="text-sm text-muted-foreground mt-1">{platform} settlement, SKU costs and net profit.</p>
          </div>
          <FilterSelect label="Platform" value={platform} onChange={handlePlatformSwitch} className="sm:w-40"
            options={RECON_PLATFORMS.map(p=>({value:p,label:p}))} />
          {activeAccountId && accounts.length > 1 ? (
            <FilterSelect label="Account" value={activeAccountId} className="sm:w-48"
              options={accounts.map(acc=>({value:acc.id,label:accountLabel(acc.name)}))}
              onChange={id=>{const acc=accounts.find(a=>a.id===id); if(acc) handleAccountSwitch(acc);}} />
          ) : activeAccountId ? (
            <Badge
              variant="outline"
              className="h-7 px-3 rounded-full border border-border bg-card font-semibold text-xs text-muted-foreground shadow-sm"
            >
              Account: {accountLabel(activeAccountName)}
            </Badge>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 w-full lg:w-auto justify-start lg:justify-end">
          {/* Engine Status Indicator */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-full bg-card border border-border text-xs font-semibold text-foreground shadow-sm">
            <span className="relative flex h-2 w-2">
              <span
                className={cn(
                  'animate-ping absolute inline-flex h-full w-full rounded-full opacity-75',
                  engineStatus === 'error'
                    ? 'bg-rose-400'
                    : engineStatus === 'processing'
                    ? 'bg-amber-400'
                    : 'bg-emerald-400'
                )}
              />
              <span
                className={cn(
                  'relative inline-flex rounded-full h-2 w-2',
                  engineStatus === 'error'
                    ? 'bg-rose-500'
                    : engineStatus === 'processing'
                    ? 'bg-amber-500'
                    : 'bg-emerald-500'
                )}
              />
            </span>
            <span className="text-[11px] font-medium tracking-wide">
              {engineStatus === 'error'
                ? 'Data unavailable'
                : engineStatus === 'processing'
                ? 'Loading data'
                : 'Data loaded'}
            </span>
          </div>

          {/* Compact Net Profit Indicator */}
          <div
            className={cn(
              'flex flex-col justify-center px-4 py-1.5 rounded-full border transition-all shadow-sm min-w-[125px]',
              netProfitLoading && netProfit === null
                ? 'border-border bg-card text-muted-foreground'
                : netProfit !== null && netProfit > 0
                ? 'border-emerald-500/30 bg-emerald-500/10'
                : netProfit !== null && netProfit < 0
                ? 'border-rose-500/30 bg-rose-500/10'
                : 'border-border bg-card'
            )}
          >
            <span className="text-[9px] font-black uppercase tracking-wider text-muted-foreground leading-tight">
              ALL TIME NET PROFIT · {platform.toUpperCase()}
            </span>
            <span
              className={cn(
                'text-sm sm:text-base font-black font-headline tracking-tight leading-none mt-0.5',
                netProfitLoading && netProfit === null
                  ? 'text-muted-foreground animate-pulse'
                  : netProfit !== null && netProfit > 0
                  ? 'text-emerald-600'
                  : netProfit !== null && netProfit < 0
                  ? 'text-rose-600'
                  : 'text-foreground'
              )}
            >
              {netProfitLoading && netProfit === null ? '...' : formatINRWithDecimals(netProfit ?? 0)}
            </span>
            {pendingCostSkus > 0 && (
              <span className="text-[9px] font-bold uppercase tracking-wider text-amber-600 leading-tight mt-0.5">
                Cost pending: {pendingCostSkus} SKU{pendingCostSkus === 1 ? '' : 's'} — profit overstated
              </span>
            )}
          </div>

          {/* Compact Import Meesho Data Icon Button */}
          <ImportMeeshoDialog
            accountId={activeAccountId}
            platform={platform}
            onUploadComplete={handleUploadComplete}
          />

          {/* Compact Reset Data Icon Button */}
          <ResetReconciliationDialog
            accountId={activeAccountId}
            platform={platform}
            accountName={activeAccountName}
            onResetComplete={handleResetComplete}
            compact
          />

          {/* Refresh All Button */}
          <Button
            onClick={handleGlobalRefresh}
            disabled={refreshing}
            size="sm"
            variant="outline"
            className="bg-card border-border text-foreground h-9 px-3 rounded-full hover:bg-muted flex items-center gap-1.5"
            title="Refresh All"
          >
            <RotateCcw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            <span className="text-xs font-semibold hidden sm:inline">Refresh All</span>
          </Button>
        </div>
      </div>

      {/* Account Verification Warning if missing */}
      {!activeAccountId && (
        <Card className="bg-card p-8 rounded-[1.5rem] border border-border text-center shadow-sm">
          <CardContent className="p-0 flex flex-col items-center justify-center space-y-2">
            <AlertCircle className="h-8 w-8 text-amber-600" />
            <h3 className="font-bold text-base text-foreground">No Active Account Selected</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              Please select an active account in the top navigation bar to load reconciliation data.
            </p>
          </CardContent>
        </Card>
      )}

      {activeAccountId && (
        <>
          {hasScope && (
            <p className="rounded-2xl bg-primary/10 px-4 py-3 text-xs font-semibold text-foreground">
              Opened with scope: {scopeAccount === 'all' || !scopeAccount ? 'Both accounts' : accountLabel(activeAccountName)}
              {' · '}{scopePlatform === 'all' || !scopePlatform ? 'All platforms' : scopePlatform}
              {scopeFrom && scopeTo ? ` · ${scopeFrom} to ${scopeTo}` : ''}
              {(scopeAccount === 'all' || scopePlatform === 'all' || !scopeAccount || !scopePlatform)
                ? ' — Profit & Loss below shows this combined scope; Financials (Step 3) is single account/platform for the same dates.'
                : ' — applied below.'}
            </p>
          )}
          {/* 0. PROFIT & LOSS — month-wise, combined + separate filters */}
          <ProfitLossSection
            key={`${platform}-${activeAccountId}-${scopeAccount || ''}-${scopePlatform || ''}`}
            initialPlatform={scopePlatform === 'all' ? undefined : platform}
            initialAccountId={scopeAccount === 'all' ? undefined : activeAccountId}
            accounts={
              accounts.length > 0
                ? accounts
                : [{ id: activeAccountId, name: activeAccountName }]
            }
            refreshTrigger={financialRefreshTrigger}
          />

          {/* 1. SKU COST MASTER (Persistent unit economics & packaging setup) */}
          <section id="sku-cost-master-section" className="space-y-4 scroll-mt-6">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-background bg-foreground px-2.5 py-1 rounded-full">
                Step 1
              </span>
              <h3 className="text-base font-semibold text-foreground">Cost Master</h3>
            </div>
            <SkuCostMaster
              accountId={activeAccountId}
              refreshTrigger={skuMasterRefreshTrigger}
              onCostConfigured={handleCostConfigured}
            />
          </section>

          {/* 2. IMPORT HISTORY & ROW ERROR AUDIT */}
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-background bg-foreground px-2.5 py-1 rounded-full">
                Step 2
              </span>
              <h3 className="text-base font-semibold text-foreground">Ingestion Log</h3>
            </div>
            <ImportHistory
              uploads={uploads}
              loading={loadingUploads}
              refreshing={refreshing}
              onRefresh={fetchUploads}
            />
          </section>

          {/* 3. FINANCIAL OVERVIEW, PERFORMANCE, SKU & DECISION ENGINE */}
          <section id="settlement-profit" className="space-y-4 pt-2 scroll-mt-6">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-black uppercase tracking-wider text-background bg-foreground px-2.5 py-1 rounded-full">
                Step 3
              </span>
              <h3 className="text-base font-semibold text-foreground">Financials</h3>
            </div>
            <FinancialDashboard
              key={`${activeAccountId}-${platform}-${scopeFrom || ''}-${scopeTo || ''}`}
              accountId={activeAccountId}
              platform={platform}
              refreshTrigger={financialRefreshTrigger}
              onSummaryChange={handleSummaryChange}
              initialFilter={scopeFrom && scopeTo ? { range: 'custom', startDate: scopeFrom, endDate: scopeTo } : undefined}
            />
          </section>
        </>
      )}
    </div>
  );
}
