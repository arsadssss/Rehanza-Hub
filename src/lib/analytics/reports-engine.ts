/**
 * Reports & Management Intelligence Engine
 *
 * Generates comprehensive executive, diagnostic, and period-over-period analytical
 * intelligence using the authoritative Reconciliation database and SKU analytics.
 */

import { sql } from '@/lib/db';
import { calculateReconciliationFinancials, resolveDateFilter } from '@/lib/reconciliation/financial-calculator';
import { calculateSkuAnalytics } from '@/lib/reconciliation/sku-analytics-calculator';
import { calculateRiskScore, calculateOpportunityScore } from '@/lib/reconciliation/decision-engine';
import type { ReconPlatform } from '@/lib/reconciliation/platform';
import {
  FinancialSummary,
  SkuProfitabilityMetric,
  ReconciliationDateFilter,
  DailyFinancialMetric,
} from '@/lib/reconciliation/types';

function round2(num: number): number {
  const sign = num < 0 ? -1 : 1;
  return sign * (Math.round((Math.abs(num) + Number.EPSILON) * 100) / 100);
}

export interface PeriodComparison {
  currentLabel: string;
  priorLabel: string;
  hasPriorData: boolean;
  revenue: { current: number; prior: number; deltaPercent: number | null };
  netProfit: { current: number; prior: number; deltaPercent: number | null };
  orders: { current: number; prior: number; deltaPercent: number | null };
  margin: {
    currentPercent: number;
    priorPercent: number;
    expansionBps: number;
    expansionPercent: number;
  };
  profitVelocity: 'expanding' | 'lagging' | 'contracting' | 'neutral';
}

export interface ProfitLeakageBreakdown {
  grossInvoiceSales: number;
  netRealizedProfit: number;
  netRetentionRate: number; // (netRealizedProfit / grossInvoiceSales) * 100
  cogs: { amount: number; percentage: number };
  packaging: { amount: number; percentage: number };
  logisticsTotal: { amount: number; percentage: number };
  forwardShipping: { amount: number; percentage: number };
  returnShipping: { amount: number; percentage: number };
  marketplaceFees: { amount: number; percentage: number };
  adSpend: { amount: number; percentage: number };
  taxesAndTcs: { amount: number; percentage: number };
  totalLeakage: number;
  totalLeakagePercentage: number;
}

export interface SettlementIntelligence {
  invoicedAmount: number;
  settledAmount: number;
  invoicedToSettledGap: number;
  averageDeductionPerOrder: number;
  settlementEfficiencyRate: number; // (settled / invoiced) * 100
  awaitingPaymentCount: number;
  disputedOrNegativeOrdersCount: number;
}

export interface MarginTrapSku {
  sku: string;
  productName: string;
  revenue: number;
  profit: number;
  profitMargin: number | null;
  totalOrders: number;
  returnRate: number;
  rtoRate: number;
  diagnosis: string;
}

export interface ReturnRtoDamageReport {
  totalOrders: number;
  deliveredOrders: number;
  deliveredRate: number;
  returnOrders: number;
  returnRate: number;
  rtoOrders: number;
  rtoRate: number;
  deliveryFailureRate: number; // ((return + rto) / total) * 100
  estimatedRtoLoss: number; // Forward freight + packaging wasted
  estimatedReturnLoss: number; // Forward freight + reverse freight + packaging
  estimateAssumptions: string;
  totalFailedDeliveryLoss: number;
  topReturnBleeders: {
    sku: string;
    productName: string;
    returnOrders: number;
    rtoOrders: number;
    totalOrders: number;
    returnRate: number;
    rtoRate: number;
    estimatedLoss: number;
  }[];
}

export interface ParetoConcentration {
  totalSkus: number;
  top20PercentSkuCount: number;
  revenueSharePercent: number;
  profitSharePercent: number;
  returnSharePercent: number;
  concentrationSummary: string;
}

export interface WaterfallStep {
  label: string;
  amount: number;
  type: 'starting' | 'deduction' | 'addition' | 'final';
  runningTotal: number;
  percentOfGross: number;
  /** Exact ledger source of this line — where the amount came from. */
  detail?: string;
}

export interface AnomalyRiskItem {
  id: string;
  type: 'CRITICAL' | 'WARNING' | 'INFO';
  title: string;
  description: string;
  affectedSku?: string;
  metric?: string;
}

export interface ActionDirective {
  priority: 1 | 2 | 3;
  type: 'STOP_BLEED' | 'SCALE_OPPORTUNITY' | 'INVESTIGATE_OPERATIONS';
  title: string;
  impactEstimate: string;
  actionText: string;
  sku?: string;
}

export interface ManagementAttentionBoard {
  top3ProfitBleeders: {
    sku: string;
    productName: string;
    lossAmount: number;
    margin: number | null;
    returnRate: number;
    rtoRate: number;
    orders: number;
    primaryCause: string;
  }[];
  top3MarginExpanders: {
    sku: string;
    productName: string;
    profit: number;
    margin: number | null;
    opportunityScore: number;
    returnRate: number;
    orders: number;
    scalingReadiness: string;
  }[];
  directives: ActionDirective[];
}

export interface ManagementReportResult {
  period: {
    from: string | null;
    to: string | null;
    label: string;
  };
  periodComparison: PeriodComparison;
  profitLeakage: ProfitLeakageBreakdown;
  settlementIntelligence: SettlementIntelligence;
  costWaterfall: WaterfallStep[];
  marginTraps: MarginTrapSku[];
  returnRtoDamage: ReturnRtoDamageReport;
  paretoConcentration: ParetoConcentration;
  businessTrajectory: {
    dates: string[];
    netMargins: number[];
    costToSalesRatios: number[];
  };
  anomalyMatrix: AnomalyRiskItem[];
  managementAttentionBoard: ManagementAttentionBoard;
  summaryParity: {
    totalSalesInvoice: number;
    settlementAmount: number;
    finalPayoutNetProfit: number;
    totalOrders: number;
  };
  /** QA-02: a failed account/platform slice must never read as empty/zero
   *  data — partial=true means some slices are missing from the totals. */
  completeness: {
    partial: boolean;
    totalSlices: number;
    failedSlices: number;
    failed: { accountId: string; platform: string; kind: string }[];
  };
}

/**
 * Derives the immediately preceding equivalent date filter for Period-over-Period comparisons.
 */
function derivePriorFilter(
  currentFilter?: ReconciliationDateFilter,
  dateBounds?: { minDate: Date; maxDate: Date }
): ReconciliationDateFilter {
  const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

  // If specific month (e.g. 2026-08 or month=8, year=2026)
  if (currentFilter?.month) {
    let year = currentFilter.year || now.getFullYear();
    let monthNum: number;
    if (currentFilter.month.includes('-')) {
      const parts = currentFilter.month.split('-');
      year = parseInt(parts[0], 10);
      monthNum = parseInt(parts[1], 10);
    } else {
      monthNum = parseInt(currentFilter.month, 10);
    }

    let priorYear = year;
    let priorMonth = monthNum - 1;
    if (priorMonth === 0) {
      priorMonth = 12;
      priorYear -= 1;
    }
    const padMonth = priorMonth.toString().padStart(2, '0');
    return {
      month: `${priorYear}-${padMonth}`,
      year: priorYear,
      range: 'month',
    };
  }

  // If custom date range or preset
  if (currentFilter?.startDate && currentFilter?.endDate) {
    const start = new Date(currentFilter.startDate);
    const end = new Date(currentFilter.endDate);
    const diffTime = Math.abs(end.getTime() - start.getTime());
    const priorEnd = new Date(start.getTime() - 86400000); // Day before start
    const priorStart = new Date(priorEnd.getTime() - diffTime);

    return {
      startDate: priorStart.toISOString().split('T')[0],
      endDate: priorEnd.toISOString().split('T')[0],
      range: 'custom',
    };
  }

  if (currentFilter?.range === '7d') {
    const end = new Date(now.getTime() - 7 * 86400000);
    const start = new Date(now.getTime() - 13 * 86400000);
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
      range: 'custom',
    };
  }

  if (currentFilter?.range === '30d') {
    const end = new Date(now.getTime() - 30 * 86400000);
    const start = new Date(now.getTime() - 59 * 86400000);
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
      range: 'custom',
    };
  }

  if (currentFilter?.range === '90d') {
    const end = new Date(now.getTime() - 90 * 86400000);
    const start = new Date(now.getTime() - 179 * 86400000);
    return {
      startDate: start.toISOString().split('T')[0],
      endDate: end.toISOString().split('T')[0],
      range: 'custom',
    };
  }

  // If 'all' and we know min and max dates, split into two halves
  if (dateBounds && dateBounds.minDate && dateBounds.maxDate) {
    const minT = dateBounds.minDate.getTime();
    const maxT = dateBounds.maxDate.getTime();
    const midT = minT + (maxT - minT) / 2;
    return {
      startDate: new Date(minT).toISOString().split('T')[0],
      endDate: new Date(midT).toISOString().split('T')[0],
      range: 'custom',
    };
  }

  return { range: 'all' };
}


async function getReturnDamageAllowance(): Promise<number> {
  try {
    const [row] = await sql`SELECT setting_value FROM app_settings WHERE setting_key = 'return_rules'`;
    const v = typeof row?.setting_value === 'string' ? JSON.parse(row.setting_value) : row?.setting_value;
    const n = Number(v?.restockableFixedLoss);
    return Number.isFinite(n) && n >= 0 ? n : 40;
  } catch { return 40; }
}

const ALL_PLATFORMS: ReconPlatform[] = ['Meesho', 'Flipkart', 'Amazon', 'Myntra'];

function mergeFinancials(list: FinancialSummary[]): FinancialSummary {
  const sum = (fn: (f: FinancialSummary) => number) => round2(list.reduce((a, f) => a + (fn(f) || 0), 0));
  const orders = {
    totalOrders: sum(f => f.orders.totalOrders), deliveredOrders: sum(f => f.orders.deliveredOrders),
    shippedOrders: sum(f => f.orders.shippedOrders), exchangeOrders: sum(f => f.orders.exchangeOrders),
    returnOrders: sum(f => f.orders.returnOrders), rtoOrders: sum(f => f.orders.rtoOrders),
    cancelOrders: sum(f => f.orders.cancelOrders), awaitingPayment: sum(f => f.orders.awaitingPayment),
    netOrders: sum(f => f.orders.netOrders),
  };
  const rate = (n: number) => orders.totalOrders > 0 ? round2((n / orders.totalOrders) * 100) : 0;
  const costKeys = ['purchaseCost','packagingCost','shippingCost','returnShippingCost','tcs','tds','claims','recoveryFees','fixedFee','meeshoCommission','warehousingFee','adsCost','returnFilingCharge'] as const;
  const costs: any = {};
  for (const k of costKeys) costs[k] = sum(f => (f.costs as any)[k]);
  const totalSales = sum(f => f.totalSalesInvoice);
  return {
    period: list[0]?.period || { from: null, to: null, label: 'All Time' },
    totalSalesInvoice: totalSales,
    settlementAmount: sum(f => f.settlementAmount),
    averageOrderValue: orders.totalOrders > 0 ? round2(totalSales / orders.totalOrders) : 0,
    gstRate: list[0]?.gstRate || 0,
    gstInputAmount: sum(f => f.gstInputAmount),
    orders: { ...orders, deliveredRate: rate(orders.deliveredOrders), shippedRate: rate(orders.shippedOrders),
      exchangeRate: rate(orders.exchangeOrders), returnRate: rate(orders.returnOrders), rtoRate: rate(orders.rtoOrders), cancelRate: rate(orders.cancelOrders) },
    costs,
    orderLevelWorkingSheetProfit: sum(f => f.orderLevelWorkingSheetProfit),
    a24NetCashflow: sum(f => f.a24NetCashflow),
    finalPayoutNetProfit: sum(f => f.finalPayoutNetProfit),
  };
}

function mergeSkuAnalytics(list: any[]): any {
  const bySku = new Map<string, any>();
  const daily = new Map<string, any>();
  for (const res of list) {
    for (const sku of res.skus || []) {
      const key = `${sku.sku}|${sku.productName}`;
      const cur = bySku.get(key) || { ...sku };
      if (bySku.has(key)) {
        for (const k of ['totalOrders','deliveredOrders','shippedOrders','exchangeOrders','returnOrders','rtoOrders','cancelOrders','netOrders','revenue','settlementAmount','purchaseCost','packagingCost','shippingCost','returnShippingCost','recoveryFees','claims','tcs','tds','fixedFee','commission','warehousingFee','profit'])
          cur[k] = round2((cur[k] || 0) + (sku[k] || 0));
      }
      bySku.set(key, cur);
    }
    for (const d of res.dailyTrends || []) {
      const cur = daily.get(d.date) || { date: d.date, orders: 0, revenue: 0, settlement: 0, profit: 0, returns: 0, rto: 0, delivered: 0 };
      for (const k of ['orders','revenue','settlement','profit','returns','rto','delivered']) cur[k] = round2(cur[k] + (d[k] || 0));
      daily.set(d.date, cur);
    }
  }
  const skus = [...bySku.values()].map((s: any) => ({
    ...s,
    profitMargin: s.revenue > 0 ? round2((s.profit / s.revenue) * 100) : null,
    returnRate: s.totalOrders > 0 ? round2((s.returnOrders / s.totalOrders) * 100) : 0,
    rtoRate: s.totalOrders > 0 ? round2((s.rtoOrders / s.totalOrders) * 100) : 0,
    deliveredRate: s.totalOrders > 0 ? round2((s.deliveredOrders / s.totalOrders) * 100) : 0,
    cancelRate: s.totalOrders > 0 ? round2((s.cancelOrders / s.totalOrders) * 100) : 0,
  }));
  return { skus, dailyTrends: [...daily.values()].sort((a, b) => a.date.localeCompare(b.date)) };
}

async function aggregateFinancials(
  accountIds: string[],
  platforms: ReconPlatform[],
  filter?: ReconciliationDateFilter,
  kind = 'financials',
) {
  const combos = accountIds.flatMap(a => platforms.map(pl => [a, pl] as const));
  const failed: { accountId: string; platform: string; kind: string }[] = [];
  const results = await Promise.all(combos.map(([a, pl]) =>
    calculateReconciliationFinancials(a, filter, pl).catch((err) => {
      console.error(`Reports slice failed (${kind} ${a} ${pl}):`, err);
      failed.push({ accountId: a, platform: pl, kind });
      return null;
    })));
  return {
    summary: mergeFinancials(results.filter(Boolean) as FinancialSummary[]),
    // Per-platform slices kept so the waterfall can apply each
    // platform's exact profit formula (Meesho fees/claims are added
    // on top; other platforms' fees/claims are already inside
    // settlement and must not be deducted/added again).
    slices: combos
      .map(([, pl], i) => ({ platform: pl, summary: results[i] as FinancialSummary | null }))
      .filter((s): s is { platform: ReconPlatform; summary: FinancialSummary } => !!s.summary),
    totalSlices: combos.length,
    failed,
  };
}

/**
 * Generates the complete Management & Analytical Reporting Suite
 */
export async function generateManagementReport(
  accountId: string | string[],
  filter?: ReconciliationDateFilter,
  platforms: ReconPlatform[] = ALL_PLATFORMS
): Promise<ManagementReportResult> {
  const accountIds = (Array.isArray(accountId) ? accountId : [accountId]).filter(Boolean);
  if (!accountIds.length) {
    throw new Error('Account context required for management report');
  }
  const scopePlatforms = platforms.length ? platforms : ALL_PLATFORMS;

  // 1. Determine date boundaries of existing data in reconciliation_transactions
  const [dateRangeRes] = await sql`
    SELECT
      MIN(order_date)::timestamp as min_date,
      MAX(order_date)::timestamp as max_date,
      COUNT(*)::int as total_rows
    FROM reconciliation_transactions
    WHERE account_id::text = ANY(${accountIds}) AND platform = ANY(${scopePlatforms});
  `;

  const minDate = dateRangeRes?.min_date ? new Date(dateRangeRes.min_date) : new Date();
  const maxDate = dateRangeRes?.max_date ? new Date(dateRangeRes.max_date) : new Date();

  // 2. Fetch Current Period Financials & SKU Analytics in parallel
  const skuFailed: { accountId: string; platform: string; kind: string }[] = [];
  const [currentAgg, skuResults] = await Promise.all([
    aggregateFinancials(accountIds, scopePlatforms, filter),
    Promise.all(accountIds.flatMap(a => scopePlatforms.map(pl =>
      calculateSkuAnalytics(a, filter, pl).catch((err) => {
        console.error(`Reports slice failed (sku-analytics ${a} ${pl}):`, err);
        skuFailed.push({ accountId: a, platform: pl, kind: 'sku-analytics' });
        return null;
      })))),
  ]);
  const currentFinancials = currentAgg.summary;
  const currentSkuAnalytics = mergeSkuAnalytics(skuResults.filter(Boolean));

  // 3. Derive and calculate Prior Period for Period-over-Period comparison
  const priorFilter = derivePriorFilter(filter, { minDate, maxDate });
  let priorFinancials: FinancialSummary | null = null;
  let priorFailed: { accountId: string; platform: string; kind: string }[] = [];
  let priorTotalSlices = 0;

  // Only calculate prior if different from current filter
  if (JSON.stringify(priorFilter) !== JSON.stringify(filter || { range: 'all' })) {
    try {
      const priorAgg = await aggregateFinancials(accountIds, scopePlatforms, priorFilter, 'prior-financials');
      priorFinancials = priorAgg.summary;
      priorFailed = priorAgg.failed;
      priorTotalSlices = priorAgg.totalSlices;
      // Every prior slice failed => no prior data, not a zero prior period.
      if (priorFailed.length >= priorTotalSlices && priorTotalSlices > 0) priorFinancials = null;
    } catch {
      priorFinancials = null;
      priorFailed = [{ accountId: accountIds.join(','), platform: scopePlatforms.join(','), kind: 'prior-financials' }];
      priorTotalSlices = Math.max(priorTotalSlices, 1);
    }
  }

  // 4. PERIOD-OVER-PERIOD (PoP) CALCULATION
  const currRev = currentFinancials.totalSalesInvoice;
  const currProfit = currentFinancials.finalPayoutNetProfit;
  const currOrders = currentFinancials.orders.totalOrders;
  const currMargin = currRev > 0 ? (currProfit / currRev) * 100 : 0;

  let priorRev = priorFinancials?.totalSalesInvoice || 0;
  let priorProfit = priorFinancials?.finalPayoutNetProfit || 0;
  let priorOrders = priorFinancials?.orders.totalOrders || 0;
  let priorMargin = priorRev > 0 ? (priorProfit / priorRev) * 100 : 0;

  const hasPriorData = priorFinancials !== null && priorOrders > 0;

  const revGrowth = hasPriorData && priorRev > 0 ? round2(((currRev - priorRev) / priorRev) * 100) : null;
  const profitGrowth = hasPriorData && priorProfit !== 0 ? round2(((currProfit - priorProfit) / Math.abs(priorProfit)) * 100) : null;
  const ordersGrowth = hasPriorData && priorOrders > 0 ? round2(((currOrders - priorOrders) / priorOrders) * 100) : null;
  const marginExpansionPercent = round2(currMargin - priorMargin);
  const marginExpansionBps = Math.round(marginExpansionPercent * 100);

  let profitVelocity: 'expanding' | 'lagging' | 'contracting' | 'neutral' = 'neutral';
  if (profitGrowth !== null && ordersGrowth !== null) {
    if (profitGrowth > ordersGrowth && profitGrowth > 0) {
      profitVelocity = 'expanding'; // Profit growing faster than orders (economies of scale)
    } else if (profitGrowth < ordersGrowth && ordersGrowth > 0) {
      profitVelocity = 'lagging'; // Orders growing faster than profits (margin compression)
    } else if (profitGrowth < 0) {
      profitVelocity = 'contracting';
    }
  }

  const periodComparison: PeriodComparison = {
    currentLabel: currentFinancials.period.label,
    priorLabel: priorFinancials?.period.label || 'Prior Comparison Period',
    hasPriorData,
    revenue: { current: currRev, prior: priorRev, deltaPercent: revGrowth },
    netProfit: { current: currProfit, prior: priorProfit, deltaPercent: profitGrowth },
    orders: { current: currOrders, prior: priorOrders, deltaPercent: ordersGrowth },
    margin: {
      currentPercent: round2(currMargin),
      priorPercent: round2(priorMargin),
      expansionBps: marginExpansionBps,
      expansionPercent: marginExpansionPercent,
    },
    profitVelocity,
  };

  // 5. PROFIT LEAKAGE & COST WATERFALL
  const costs = currentFinancials.costs;
  const cogsAmount = Math.abs(costs.purchaseCost);
  const packagingAmount = Math.abs(costs.packagingCost);
  const forwardShippingAmount = Math.abs(costs.shippingCost);
  const returnShippingAmount = Math.abs(costs.returnShippingCost);
  const logisticsTotalAmount = forwardShippingAmount + returnShippingAmount;
  const adSpendAmount = Math.abs(costs.adsCost);

  // Exact ledger lines, per platform profit formula
  // (financial-calculator.ts): Meesho deducts recovery/fixed/
  // commission/warehousing and adds claims on top of settlement;
  // Flipkart/Amazon/Myntra settlement is already net of those fees
  // and claims, so deducting/adding them again double-counts — that
  // double-count was the unexplained gap between the waterfall
  // running total and Final Net Profit. Return filing charge is
  // deducted on every platform; TCS/TDS credits add back everywhere.
  const slices = currentAgg.slices;
  const meeshoSlices = slices.filter((s) => s.platform === 'Meesho');
  const sumSlice = (list: typeof slices, fn: (s: FinancialSummary) => number) =>
    round2(list.reduce((a, s) => a + (fn(s.summary) || 0), 0));
  const filingAmount = sumSlice(slices, (s) => Math.abs(s.costs.returnFilingCharge));
  const meeshoRecovery = sumSlice(meeshoSlices, (s) => Math.abs(s.costs.recoveryFees));
  const meeshoFixedFee = sumSlice(meeshoSlices, (s) => Math.abs(s.costs.fixedFee));
  const meeshoCommission = sumSlice(meeshoSlices, (s) => Math.abs(s.costs.meeshoCommission));
  const meeshoWarehousing = sumSlice(meeshoSlices, (s) => Math.abs(s.costs.warehousingFee));
  const meeshoFeesAmount = round2(meeshoRecovery + meeshoFixedFee + meeshoCommission + meeshoWarehousing);
  const marketplaceFeesAmount = round2(filingAmount + meeshoFeesAmount);
  const meeshoClaims = sumSlice(meeshoSlices, (s) => s.costs.claims);
  const taxCreditsAmount = round2(Math.abs(costs.tcs) + Math.abs(costs.tds));

  const taxesAmount = round2(Math.abs(costs.tcs) + Math.abs(costs.tds));

  const totalLeakageAmount = round2(
    cogsAmount + packagingAmount + logisticsTotalAmount + marketplaceFeesAmount + adSpendAmount + taxesAmount - meeshoClaims
  );

  const safeDiv = (val: number, base: number) => (base > 0 ? round2((val / base) * 100) : 0);

  const profitLeakage: ProfitLeakageBreakdown = {
    grossInvoiceSales: currRev,
    netRealizedProfit: currProfit,
    netRetentionRate: safeDiv(currProfit, currRev),
    cogs: { amount: cogsAmount, percentage: safeDiv(cogsAmount, currRev) },
    packaging: { amount: packagingAmount, percentage: safeDiv(packagingAmount, currRev) },
    logisticsTotal: { amount: logisticsTotalAmount, percentage: safeDiv(logisticsTotalAmount, currRev) },
    forwardShipping: { amount: forwardShippingAmount, percentage: safeDiv(forwardShippingAmount, currRev) },
    returnShipping: { amount: returnShippingAmount, percentage: safeDiv(returnShippingAmount, currRev) },
    marketplaceFees: { amount: marketplaceFeesAmount, percentage: safeDiv(marketplaceFeesAmount, currRev) },
    adSpend: { amount: adSpendAmount, percentage: safeDiv(adSpendAmount, currRev) },
    taxesAndTcs: { amount: taxesAmount, percentage: safeDiv(taxesAmount, currRev) },
    totalLeakage: totalLeakageAmount,
    totalLeakagePercentage: safeDiv(totalLeakageAmount, currRev),
  };

  // Cost Structure Waterfall — mathematically continuous, every line
  // is an exact ledger deduction/credit from the profit formula, so
  // the running total before the final line equals Final Net Profit.
  const settlementAmount = currentFinancials.settlementAmount;
  const settlementGap = round2(currRev - settlementAmount);
  const inr = (v: number) => `₹${Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  let running = currRev;
  const step = (label: string, amount: number, type: WaterfallStep['type'], detail: string): WaterfallStep => {
    running = round2(running + amount);
    return { label, amount: round2(amount), type, runningTotal: running, percentOfGross: safeDiv(Math.abs(amount), currRev), detail };
  };
  const costWaterfall: WaterfallStep[] = [
    { label: 'Gross Invoice Sales', amount: currRev, type: 'starting', runningTotal: running, percentOfGross: 100, detail: 'Imported order invoice total, selected scope' },
    step('Marketplace Deductions, Returns & Settlement Gap', -settlementGap, 'deduction',
      `Gross ${inr(currRev)} − bank settlement ${inr(settlementAmount)} (commission, logistics, returns/RTO and unsettled orders are inside this gap)`),
    step('Cost of Goods Sold (COGS)', -cogsAmount, 'deduction', 'SKU purchase cost from Cost Master, imported orders'),
    step('Packaging Materials', -packagingAmount, 'deduction', 'Packaging cost per imported order'),
    step('Campaign Ad Spend', -adSpendAmount, 'deduction', 'Imported ads cost, deduction month'),
    step('Return Filing Charge', -filingAmount, 'deduction', 'Monthly return filing charge, all platforms in scope'),
    step('Meesho Fees (Recovery, Fixed, Commission, Warehousing)', -meeshoFeesAmount, 'deduction',
      `Meesho ledger only: recovery ${inr(meeshoRecovery)} + fixed ${inr(meeshoFixedFee)} + commission ${inr(meeshoCommission)} + warehousing ${inr(meeshoWarehousing)}. Flipkart/Amazon/Myntra fees are already inside settlement — not deducted again`),
    step('Meesho Claims', meeshoClaims, 'addition',
      'Meesho claim credits added on top of settlement. Other platforms’ claims are already inside settlement — not added again'),
    step('Tax Credits (TCS/TDS)', taxCreditsAmount, 'addition',
      `TCS ${inr(costs.tcs)} + TDS ${inr(costs.tds)} claimable credits, all platforms`),
    { label: 'Final Realized Net Profit', amount: currProfit, type: 'final', runningTotal: currProfit, percentOfGross: safeDiv(currProfit, currRev), detail: 'Running total above — no unexplained adjustment' },
  ];

  // 6. SETTLEMENT & RECONCILIATION INTELLIGENCE
  const invoicedToSettledGap = round2(currRev - currentFinancials.settlementAmount);
  const averageDeductionPerOrder = currOrders > 0 ? round2(invoicedToSettledGap / currOrders) : 0;
  const settlementEfficiencyRate = currRev > 0 ? round2((currentFinancials.settlementAmount / currRev) * 100) : 0;

  const disputedRange = resolveDateFilter(filter);
  const [disputedRes] = await sql`
    SELECT COUNT(*)::int as c FROM reconciliation_transactions
    WHERE account_id::text = ANY(${accountIds}) AND platform = ANY(${scopePlatforms})
      AND (payment <= 0 OR recovery_amount < 0)
      AND (${disputedRange.startDate}::timestamp IS NULL OR order_date >= ${disputedRange.startDate}::timestamp)
      AND (${disputedRange.endDate}::timestamp IS NULL OR order_date <= ${disputedRange.endDate}::timestamp);
  `;

  const settlementIntelligence: SettlementIntelligence = {
    invoicedAmount: currRev,
    settledAmount: currentFinancials.settlementAmount,
    invoicedToSettledGap,
    averageDeductionPerOrder,
    settlementEfficiencyRate,
    awaitingPaymentCount: currentFinancials.orders.awaitingPayment,
    disputedOrNegativeOrdersCount: disputedRes?.c || 0,
  };

  // 7. SKU UNIT ECONOMICS & MARGIN TRAP DETECTION
  const allSkus: SkuProfitabilityMetric[] = currentSkuAnalytics.skus || [];
  const marginTraps: MarginTrapSku[] = [];

  for (const s of allSkus) {
    const isTrap = (s.revenue > 3000 && s.profit < 0) || (s.revenue > 10000 && s.profitMargin !== null && s.profitMargin < 3);
    if (isTrap) {
      let diagnosis = 'High sales volume operating at an absolute financial loss.';
      if (s.returnRate > 20) {
        diagnosis = `Severe customer return rate (${s.returnRate}%) is wiping out unit margins.`;
      } else if (s.rtoRate > 25) {
        diagnosis = `High RTO courier failure rate (${s.rtoRate}%) destroying forward logistics costs.`;
      } else if (s.purchaseCost < 0 && Math.abs(s.purchaseCost) > s.revenue * 0.6) {
        diagnosis = 'Product purchase COGS exceeds 60% of invoice price. Price increase or supplier negotiation required.';
      }

      marginTraps.push({
        sku: s.sku,
        productName: s.productName,
        revenue: s.revenue,
        profit: s.profit,
        profitMargin: s.profitMargin,
        totalOrders: s.totalOrders,
        returnRate: s.returnRate,
        rtoRate: s.rtoRate,
        diagnosis,
      });
    }
  }

  // Sort margin traps by largest negative profit first
  marginTraps.sort((a, b) => a.profit - b.profit);

  // 8. RETURN & RTO IMPACT REPORT
  const ordersSummary = currentFinancials.orders;
  const avgShipping = ordersSummary.totalOrders > 0 ? forwardShippingAmount / ordersSummary.totalOrders : 50;
  const avgPackaging = ordersSummary.totalOrders > 0 ? packagingAmount / ordersSummary.totalOrders : 20;

  // RTO Loss: Forward courier + packaging wasted
  const estimatedRtoLoss = round2(ordersSummary.rtoOrders * (avgShipping + avgPackaging));
  // Return Loss: Forward courier + reverse courier + packaging + damage allowance (~₹40)
  const damageAllowance = await getReturnDamageAllowance();
  const estimatedReturnLoss = round2(ordersSummary.returnOrders * (avgShipping * 1.8 + avgPackaging + damageAllowance));
  const totalFailedDeliveryLoss = round2(estimatedRtoLoss + estimatedReturnLoss);

  const deliveryFailureRate = ordersSummary.totalOrders > 0
    ? round2(((ordersSummary.returnOrders + ordersSummary.rtoOrders) / ordersSummary.totalOrders) * 100)
    : 0;

  const topReturnBleeders = allSkus
    .filter((s) => s.returnOrders > 0 || s.rtoOrders > 0)
    .map((s) => {
      const loss = round2(s.returnOrders * (avgShipping * 1.8 + avgPackaging + damageAllowance) + s.rtoOrders * (avgShipping + avgPackaging));
      return {
        sku: s.sku,
        productName: s.productName,
        returnOrders: s.returnOrders,
        rtoOrders: s.rtoOrders,
        totalOrders: s.totalOrders,
        returnRate: s.returnRate,
        rtoRate: s.rtoRate,
        estimatedLoss: loss,
      };
    })
    .sort((a, b) => b.estimatedLoss - a.estimatedLoss)
    .slice(0, 5);

  const returnRtoDamage: ReturnRtoDamageReport = {
    totalOrders: ordersSummary.totalOrders,
    deliveredOrders: ordersSummary.deliveredOrders,
    deliveredRate: ordersSummary.deliveredRate,
    returnOrders: ordersSummary.returnOrders,
    returnRate: ordersSummary.returnRate,
    rtoOrders: ordersSummary.rtoOrders,
    rtoRate: ordersSummary.rtoRate,
    deliveryFailureRate,
    estimatedRtoLoss,
    estimatedReturnLoss,
    totalFailedDeliveryLoss,
    estimateAssumptions: `Estimate only: average shipping ₹${round2(avgShipping)}, average packaging ₹${round2(avgPackaging)}, return damage allowance ₹${damageAllowance} per return (Settings > Return Rules).`,
    topReturnBleeders,
  };

  // 9. PARETO CONCENTRATION ANALYSIS (80/20 Rule)
  const totalSkusCount = allSkus.length;
  const top20Count = totalSkusCount ? Math.max(1, Math.ceil(totalSkusCount * 0.2)) : 0;

  // Revenue concentration
  const skusByRev = [...allSkus].sort((a, b) => b.revenue - a.revenue);
  const top20RevSum = skusByRev.slice(0, top20Count).reduce((acc, s) => acc + s.revenue, 0);
  const revenueSharePercent = currRev > 0 ? round2((top20RevSum / currRev) * 100) : 0;

  // Profit concentration (among positive profit contributors)
  const positiveSkus = allSkus.filter((s) => s.profit > 0).sort((a, b) => b.profit - a.profit);
  const totalPositiveProfit = positiveSkus.reduce((acc, s) => acc + s.profit, 0);
  const top20PositiveProfit = positiveSkus.slice(0, top20Count).reduce((acc, s) => acc + s.profit, 0);
  const profitSharePercent = totalPositiveProfit > 0 ? round2((top20PositiveProfit / totalPositiveProfit) * 100) : 0;

  // Return concentration
  const totalReturnsCount = ordersSummary.returnOrders + ordersSummary.rtoOrders;
  const skusByReturns = [...allSkus].sort((a, b) => b.returnOrders + b.rtoOrders - (a.returnOrders + a.rtoOrders));
  const top20ReturnsSum = skusByReturns.slice(0, top20Count).reduce((acc, s) => acc + s.returnOrders + s.rtoOrders, 0);
  const returnSharePercent = totalReturnsCount > 0 ? round2((top20ReturnsSum / totalReturnsCount) * 100) : 0;

  const paretoConcentration: ParetoConcentration = {
    totalSkus: totalSkusCount,
    top20PercentSkuCount: top20Count,
    revenueSharePercent,
    profitSharePercent,
    returnSharePercent,
    concentrationSummary: totalSkusCount
      ? `Top ${top20Count} SKUs (${Math.round((top20Count / totalSkusCount) * 100)}% of catalog) drive ${revenueSharePercent}% of total sales and ${profitSharePercent}% of profitable margins.`
      : 'No data in this scope.',
  };

  // 10. BUSINESS TRENDS & TRAJECTORY
  const dailyTrends: DailyFinancialMetric[] = currentSkuAnalytics.dailyTrends || [];
  const trajectoryDates: string[] = [];
  const trajectoryMargins: number[] = [];
  const trajectoryCostRatios: number[] = [];

  for (const d of dailyTrends) {
    trajectoryDates.push(d.date);
    const m = d.revenue > 0 ? round2((d.profit / d.revenue) * 100) : 0;
    const costRatio = d.revenue > 0 ? round2(((d.revenue - d.profit) / d.revenue) * 100) : 100;
    trajectoryMargins.push(m);
    trajectoryCostRatios.push(costRatio);
  }

  // 11. ANOMALY & RISK DETECTION MATRIX
  const anomalyMatrix: AnomalyRiskItem[] = [];

  // Anomaly: Any SKU with return rate > 20%
  for (const s of allSkus) {
    if (s.totalOrders >= 10 && s.returnRate >= 20) {
      anomalyMatrix.push({
        id: `risk-return-${s.sku}`,
        type: 'CRITICAL',
        title: `High Return Anomaly: ${s.sku}`,
        description: `${s.returnRate}% customer return rate (${s.returnOrders} returned of ${s.totalOrders} ordered). E-commerce benchmark is <12%.`,
        affectedSku: s.sku,
        metric: `${s.returnRate}% Return Rate`,
      });
    }
    if (s.totalOrders >= 10 && s.rtoRate >= 25) {
      anomalyMatrix.push({
        id: `risk-rto-${s.sku}`,
        type: 'CRITICAL',
        title: `High RTO Courier Burn: ${s.sku}`,
        description: `${s.rtoRate}% RTO failure rate (${s.rtoOrders} undelivered packages). Wasting freight on uncompleted shipments.`,
        affectedSku: s.sku,
        metric: `${s.rtoRate}% RTO Rate`,
      });
    }
  }

  // Anomaly: Overall business delivery failure
  if (deliveryFailureRate > 35) {
    anomalyMatrix.push({
      id: 'risk-biz-delivery-drag',
      type: 'WARNING',
      title: 'High Overall Delivery Failure Drag',
      description: `${deliveryFailureRate}% of dispatched shipments result in Customer Returns or RTOs, causing severe logistics cost leakage.`,
      metric: `${deliveryFailureRate}% Failure Rate`,
    });
  }

  // Anomaly: Pending SKU costs
  const pendingCostSkus = allSkus.filter((s) => s.purchaseCost === 0 && s.totalOrders > 0);
  if (pendingCostSkus.length > 0) {
    anomalyMatrix.push({
      id: 'info-pending-costs',
      type: 'INFO',
      title: `${pendingCostSkus.length} SKUs Missing Purchase Cost`,
      description: 'Some products have unconfigured purchase costs in SKU Cost Master, which may result in overestimated profit calculation.',
      metric: `${pendingCostSkus.length} SKUs`,
    });
  }

  // 12. MANAGEMENT ATTENTION BOARD
  const sortedByLoss = [...allSkus].filter((s) => s.profit < 0).sort((a, b) => a.profit - b.profit);
  const top3Bleeders = sortedByLoss.slice(0, 3).map((s) => {
    let cause = 'Low unit margin';
    if (s.returnRate > 20) cause = `Disproportionate Return Rate (${s.returnRate}%)`;
    else if (s.rtoRate > 20) cause = `High RTO Non-Delivery (${s.rtoRate}%)`;
    else if (s.purchaseCost < 0 && Math.abs(s.purchaseCost) > s.revenue * 0.7) cause = 'High COGS purchase cost';

    return {
      sku: s.sku,
      productName: s.productName,
      lossAmount: Math.abs(s.profit),
      margin: s.profitMargin,
      returnRate: s.returnRate,
      rtoRate: s.rtoRate,
      orders: s.totalOrders,
      primaryCause: cause,
    };
  });

  const sortedByOpportunity = [...allSkus]
    .filter((s) => s.profit > 0 && s.totalOrders >= 5)
    .sort((a, b) => calculateOpportunityScore(b) - calculateOpportunityScore(a));

  const top3Expanders = sortedByOpportunity.slice(0, 3).map((s) => ({
    sku: s.sku,
    productName: s.productName,
    profit: s.profit,
    margin: s.profitMargin,
    opportunityScore: calculateOpportunityScore(s),
    returnRate: s.returnRate,
    orders: s.totalOrders,
    scalingReadiness: s.returnRate < 10 && (s.profitMargin || 0) > 15 ? 'Prime Scale Candidate' : 'Stable Margin Performer',
  }));

  const directives: ActionDirective[] = [];

  // Directive 1: Halt or reprice worst bleeder
  if (top3Bleeders.length > 0) {
    const b = top3Bleeders[0];
    directives.push({
      priority: 1,
      type: 'STOP_BLEED',
      title: `Eliminate Loss Leader: ${b.sku}`,
      impactEstimate: `Recovers up to ₹${b.lossAmount.toLocaleString('en-IN')} net loss`,
      actionText: `Pause active advertising campaigns or increase listing price by 15-20%. Current return rate is ${b.returnRate}% and unit margin is negative.`,
      sku: b.sku,
    });
  }

  // Directive 2: Scale top opportunity SKU
  if (top3Expanders.length > 0) {
    const e = top3Expanders[0];
    directives.push({
      priority: 2,
      type: 'SCALE_OPPORTUNITY',
      title: `Scale Winning SKU: ${e.sku}`,
      impactEstimate: `Projected +₹${Math.round(e.profit * 1.5).toLocaleString('en-IN')} additional profit at 1.5x volume`,
      actionText: `Increase marketplace ad budget and restock inventory. SKU delivers healthy ${e.margin}% margin with low ${e.returnRate}% return rate.`,
      sku: e.sku,
    });
  }

  // Directive 3: Reverse logistics investigation
  if (topReturnBleeders.length > 0) {
    const tr = topReturnBleeders[0];
    directives.push({
      priority: 3,
      type: 'INVESTIGATE_OPERATIONS',
      title: `Audit Quality & Sizing: ${tr.sku}`,
      impactEstimate: `Saves approx ₹${tr.estimatedLoss.toLocaleString('en-IN')} in reverse freight`,
      actionText: `Inspect product packaging, color consistency, and size charts. With ${tr.returnOrders} customer returns, packaging improvements will directly stop reverse courier loss.`,
      sku: tr.sku,
    });
  }

  const managementAttentionBoard: ManagementAttentionBoard = {
    top3ProfitBleeders: top3Bleeders,
    top3MarginExpanders: top3Expanders,
    directives,
  };

  return {
    period: currentFinancials.period,
    periodComparison,
    profitLeakage,
    settlementIntelligence,
    costWaterfall,
    marginTraps,
    returnRtoDamage,
    paretoConcentration,
    businessTrajectory: {
      dates: trajectoryDates,
      netMargins: trajectoryMargins,
      costToSalesRatios: trajectoryCostRatios,
    },
    anomalyMatrix,
    managementAttentionBoard,
    summaryParity: {
      totalSalesInvoice: currRev,
      settlementAmount: currentFinancials.settlementAmount,
      finalPayoutNetProfit: currProfit,
      totalOrders: currOrders,
    },
    completeness: (() => {
      const failed = [...currentAgg.failed, ...skuFailed, ...priorFailed];
      const totalSlices = currentAgg.totalSlices
        + accountIds.length * scopePlatforms.length
        + priorTotalSlices;
      return { partial: failed.length > 0, totalSlices, failedSlices: failed.length, failed };
    })(),
  };
}
