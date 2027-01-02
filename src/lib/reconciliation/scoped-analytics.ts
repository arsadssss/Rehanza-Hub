/**
 * Canonical-scope Business Intelligence analytics (R-01).
 *
 * The Reports page scope is account (Both Accounts = Shop + Lifestyle,
 * alias ids included) × platform (All = Meesho/Flipkart/Amazon/Myntra) ×
 * date range — the same scope /api/analytics uses for the management
 * report. The decision-engine and sku-analytics endpoints used to read
 * only the x-account-id header (one account) and default the platform to
 * Meesho, so Both Accounts showed "0 SKUs Evaluated / No high risk /
 * Portfolio health stable" next to a report with real gross and loss
 * SKUs. This module resolves that canonical scope and merges the
 * per-account × per-platform slices exactly like reports-engine does.
 *
 * Legacy callers (Reconciliation section) send no `account` param: they
 * keep the old single header-account + single-platform behaviour.
 */

import { getCanonicalAccounts, resolveCanonicalIds } from '@/lib/account-canonical';
import { calculateSkuAnalytics } from './sku-analytics-calculator';
import { buildDecisionResult } from './decision-engine';
import { RECON_PLATFORMS, type ReconPlatform } from './platform';
import type {
  DecisionEngineResult,
  LossConcentrationItem,
  ReconciliationDateFilter,
  SkuAnalyticsResult,
  SkuProfitabilityMetric,
  SkuRankings,
} from './types';

export interface BiScope {
  accountIds: string[];
  platforms: ReconPlatform[];
  /** Human label, e.g. "All platforms · Both accounts". */
  label: string;
}

export interface SliceCompleteness {
  totalSlices: number;
  failedSlices: number;
  partial: boolean;
}

function round2(num: number): number {
  const sign = num < 0 ? -1 : 1;
  return sign * (Math.round((Math.abs(num) + Number.EPSILON) * 100) / 100);
}

/**
 * Resolve the BI scope from query params + header account.
 * - `account` present: canonical scope ('all' = both shops incl. alias
 *   ids; a shop id expands to its alias group; unknown id passes through).
 * - `account` absent: legacy single header account.
 * - `platform=all`: every platform; a named platform: that one;
 *   absent: Meesho (legacy default); unknown: throws (caller 400s).
 * Returns null when no account context exists at all.
 */
export async function resolveBiScope(
  searchParams: URLSearchParams,
  headerAccountId: string | null | undefined,
): Promise<BiScope | null> {
  const platformParam = searchParams.get('platform');
  let platforms: ReconPlatform[];
  if (!platformParam) {
    platforms = ['Meesho'];
  } else if (platformParam === 'all') {
    platforms = [...RECON_PLATFORMS];
  } else {
    const match = RECON_PLATFORMS.find(
      (p) => p.toLowerCase() === platformParam.trim().toLowerCase(),
    );
    if (!match) throw new Error(`Unsupported reconciliation platform: ${platformParam}`);
    platforms = [match];
  }

  const accountParam = searchParams.get('account');
  let accountIds: string[] = [];
  let accountLabel = 'Selected account';
  if (accountParam) {
    const canonicalAccounts = await getCanonicalAccounts().catch(() => []);
    accountIds = resolveCanonicalIds(canonicalAccounts, accountParam);
    if (!accountIds.length) accountIds = [accountParam];
    if (accountParam === 'all') {
      accountLabel = 'Both accounts';
    } else {
      const group = canonicalAccounts.find((a) =>
        a.aliasIds.some((id) => accountIds.includes(id)),
      );
      if (group) accountLabel = group.label;
    }
  } else if (headerAccountId) {
    accountIds = [headerAccountId];
  }
  if (!accountIds.length) return null;

  const platformLabel =
    platforms.length === RECON_PLATFORMS.length ? 'All platforms' : platforms.join(', ');
  return { accountIds, platforms, label: `${platformLabel} · ${accountLabel}` };
}

const SUM_KEYS = [
  'totalOrders', 'deliveredOrders', 'shippedOrders', 'exchangeOrders',
  'returnOrders', 'rtoOrders', 'cancelOrders', 'netOrders', 'revenue',
  'settlementAmount', 'purchaseCost', 'packagingCost', 'shippingCost',
  'returnShippingCost', 'recoveryFees', 'claims', 'tcs', 'tds', 'fixedFee',
  'commission', 'warehousingFee', 'profit',
] as const;

function mergeSkus(list: SkuAnalyticsResult[]): SkuProfitabilityMetric[] {
  const bySku = new Map<string, SkuProfitabilityMetric & { aovWeight: number; aovSum: number }>();
  for (const res of list) {
    for (const sku of res.skus || []) {
      const key = `${sku.sku}|${sku.productName}`;
      const cur = bySku.get(key);
      if (!cur) {
        bySku.set(key, {
          ...sku,
          aovWeight: sku.aov != null ? sku.totalOrders : 0,
          aovSum: sku.aov != null ? sku.aov * sku.totalOrders : 0,
        });
        continue;
      }
      for (const k of SUM_KEYS) cur[k] = round2((cur[k] || 0) + (sku[k] || 0));
      cur.adsCost = round2((cur.adsCost || 0) + (sku.adsCost || 0));
      cur.workingSheetProfit = round2((cur.workingSheetProfit || 0) + (sku.workingSheetProfit || 0));
      cur.nonOrderSettlement = round2((cur.nonOrderSettlement || 0) + (sku.nonOrderSettlement || 0));
      cur.returnFilingCharge = round2((cur.returnFilingCharge || 0) + (sku.returnFilingCharge || 0));
      // Cost is only "configured" for the merged SKU when every slice is.
      if (sku.costStatus !== 'configured') cur.costStatus = 'pending';
      if (sku.aov != null) {
        cur.aovWeight += sku.totalOrders;
        cur.aovSum += sku.aov * sku.totalOrders;
      }
    }
  }
  return [...bySku.values()].map(({ aovWeight, aovSum, ...s }) => ({
    ...s,
    profitMargin: s.revenue !== 0 ? round2((s.profit / s.revenue) * 100) : null,
    aov: aovWeight > 0 ? round2(aovSum / aovWeight) : null,
    returnRate: s.totalOrders > 0 ? round2((s.returnOrders / s.totalOrders) * 100) : 0,
    rtoRate: s.totalOrders > 0 ? round2((s.rtoOrders / s.totalOrders) * 100) : 0,
    deliveredRate: s.totalOrders > 0 ? round2((s.deliveredOrders / s.totalOrders) * 100) : 0,
    cancelRate: s.totalOrders > 0 ? round2((s.cancelOrders / s.totalOrders) * 100) : 0,
  }));
}

/** Same ranking rules as calculateSkuAnalytics, over merged SKUs. */
function rankSkus(skus: SkuProfitabilityMetric[]): SkuRankings {
  const rankings: SkuRankings = {
    topRevenueSku: null, topProfitSku: null, topOrdersSku: null,
    worstProfitSku: null, highestReturnSku: null, highestRtoSku: null,
  };
  if (!skus.length) return rankings;
  const byProfit = [...skus].sort((a, b) => b.profit - a.profit);
  rankings.topRevenueSku = [...skus].sort((a, b) => b.revenue - a.revenue)[0] || null;
  rankings.topProfitSku = byProfit[0] || null;
  rankings.topOrdersSku = [...skus].sort((a, b) => b.totalOrders - a.totalOrders)[0] || null;
  rankings.worstProfitSku = byProfit[byProfit.length - 1] || null;
  const withReturns = skus.filter((s) => s.returnOrders > 0);
  rankings.highestReturnSku =
    [...(withReturns.length ? withReturns : skus)].sort((a, b) => b.returnRate - a.returnRate)[0] || null;
  const withRto = skus.filter((s) => s.rtoOrders > 0);
  rankings.highestRtoSku =
    [...(withRto.length ? withRto : skus)].sort((a, b) => b.rtoRate - a.rtoRate)[0] || null;
  return rankings;
}

function mergeLossConcentration(list: SkuAnalyticsResult[]): LossConcentrationItem[] {
  const byName = new Map<string, LossConcentrationItem>();
  for (const res of list) {
    for (const item of res.lossConcentration || []) {
      const cur = byName.get(item.name);
      if (cur) cur.amount = round2(cur.amount + item.amount);
      else byName.set(item.name, { ...item });
    }
  }
  const items = [...byName.values()];
  const total = items.reduce((sum, i) => sum + Math.abs(i.amount), 0);
  return items
    .map((i) => ({ ...i, percentage: total > 0 ? round2((Math.abs(i.amount) / total) * 100) : 0 }))
    .sort((a, b) => Math.abs(b.amount) - Math.abs(a.amount));
}

/**
 * SKU analytics over the canonical scope: one slice per account ×
 * platform, merged. A single slice is returned untouched (legacy parity).
 * Throws when every slice fails — an error must never read as "no data".
 */
export async function calculateScopedSkuAnalytics(
  scope: BiScope,
  filter?: ReconciliationDateFilter,
): Promise<{ result: SkuAnalyticsResult; completeness: SliceCompleteness }> {
  const combos = scope.accountIds.flatMap((a) => scope.platforms.map((pl) => [a, pl] as const));
  let failedSlices = 0;
  const results = await Promise.all(combos.map(([a, pl]) =>
    calculateSkuAnalytics(a, filter, pl).catch((err) => {
      console.error(`BI slice failed (sku-analytics ${a} ${pl}):`, err);
      failedSlices++;
      return null;
    })));
  const ok = results.filter(Boolean) as SkuAnalyticsResult[];
  const completeness: SliceCompleteness = {
    totalSlices: combos.length,
    failedSlices,
    partial: failedSlices > 0,
  };
  if (!ok.length) throw new Error('SKU analytics unavailable for the selected scope');
  if (ok.length === 1 && combos.length === 1) return { result: ok[0], completeness };

  const skus = mergeSkus(ok);
  const daily = new Map<string, SkuAnalyticsResult['dailyTrends'][number]>();
  for (const res of ok) {
    for (const d of res.dailyTrends || []) {
      const cur = daily.get(d.date) || {
        date: d.date, orders: 0, revenue: 0, settlement: 0,
        profit: 0, returns: 0, rto: 0, delivered: 0,
      };
      for (const k of ['orders', 'revenue', 'settlement', 'profit', 'returns', 'rto', 'delivered'] as const) {
        cur[k] = round2(cur[k] + (d[k] || 0));
      }
      daily.set(d.date, cur);
    }
  }

  const topPerformingProducts = [...skus]
    .sort((a, b) => b.totalOrders - a.totalOrders || b.revenue - a.revenue || a.sku.localeCompare(b.sku))
    .slice(0, 10)
    .map((s, idx) => ({
      rank: idx + 1, sku: s.sku, productName: s.productName,
      totalOrders: s.totalOrders, deliveredOrders: s.deliveredOrders,
      revenue: s.revenue, profit: s.profit,
    }));

  const returnItem = (s: SkuProfitabilityMetric, idx: number, count: number) => ({
    rank: idx + 1, sku: s.sku, productName: s.productName,
    totalOrders: s.totalOrders, returnOrders: s.returnOrders,
    rtoOrders: s.rtoOrders, count,
    rate: s.totalOrders > 0 ? round2((count / s.totalOrders) * 100) : 0,
  });
  const byCount = (countOf: (s: SkuProfitabilityMetric) => number) => (a: SkuProfitabilityMetric, b: SkuProfitabilityMetric) =>
    countOf(b) - countOf(a) || b.totalOrders - a.totalOrders || a.sku.localeCompare(b.sku);
  const topReturnsRto = {
    combined: skus.filter((s) => s.returnOrders + s.rtoOrders > 0)
      .sort(byCount((s) => s.returnOrders + s.rtoOrders)).slice(0, 10)
      .map((s, i) => returnItem(s, i, s.returnOrders + s.rtoOrders)),
    returnsOnly: skus.filter((s) => s.returnOrders > 0)
      .sort(byCount((s) => s.returnOrders)).slice(0, 10)
      .map((s, i) => returnItem(s, i, s.returnOrders)),
    rtoOnly: skus.filter((s) => s.rtoOrders > 0)
      .sort(byCount((s) => s.rtoOrders)).slice(0, 10)
      .map((s, i) => returnItem(s, i, s.rtoOrders)),
  };

  return {
    result: {
      period: ok[0].period,
      skus,
      rankings: rankSkus(skus),
      lossConcentration: mergeLossConcentration(ok),
      dailyTrends: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)),
      topReturnsRto,
      topPerformingProducts,
    },
    completeness,
  };
}

/** Decision engine over the same canonical scope. */
export async function generateScopedDecisionRecommendations(
  scope: BiScope,
  filter?: ReconciliationDateFilter,
): Promise<{ result: DecisionEngineResult; completeness: SliceCompleteness }> {
  const { result: analytics, completeness } = await calculateScopedSkuAnalytics(scope, filter);
  return { result: buildDecisionResult(analytics.skus, analytics.period), completeness };
}
