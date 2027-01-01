/**
 * Financial Calculator for Meesho Reconciliation (Phase 2A)
 * 
 * Reusable server-side financial calculation layer that reproduces the exact
 * financial logic of the reference Meesho Reconciliation.xlsx workbook.
 * 
 * Centralizes all SQL aggregations, date filtering, and financial formulas.
 */

import { sql } from '@/lib/db';
import {
  ReconciliationDateFilter,
  DateFilterRange,
  OrderStatusBreakdown,
  FinancialCostMetrics,
  FinancialSummary,
  PendingCostWarning,
} from './types';
import type { ReconPlatform } from './platform';
import { monthsTouched } from './allocation';

/**
 * Format a numeric value safely to 2 decimal places
 */
function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Resolve date filter into absolute start and end date bounds
 */
export function resolveDateFilter(filter?: ReconciliationDateFilter): DateFilterRange {
  if (!filter || filter.range === 'all') {
    return { startDate: null, endDate: null, label: 'All Available Data' };
  }

  const istToday = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const addDays = (date: string, days: number) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
  };

  const presetDays = filter.range === '7d' ? 7 : filter.range === '30d' ? 30 : filter.range === '90d' ? 90 : null;
  if (presetDays) {
    return {
      startDate: `${addDays(istToday, -(presetDays - 1))} 00:00:00`,
      endDate: `${istToday} 23:59:59.999`,
      label: `Last ${presetDays} Days`,
    };
  }

  if (filter.range === 'month' && !filter.month) {
    filter = { ...filter, month: istToday.slice(0, 7) };
  }

  if (filter.month) {
    let year = filter.year || Number(istToday.slice(0, 4));
    let monthNum: number;
    if (filter.month.includes('-')) {
      const parts = filter.month.split('-');
      year = parseInt(parts[0], 10);
      monthNum = parseInt(parts[1], 10);
    } else {
      monthNum = parseInt(filter.month, 10);
    }
    if (!isNaN(year) && !isNaN(monthNum) && monthNum >= 1 && monthNum <= 12) {
      const pad = (n: number) => String(n).padStart(2, '0');
      const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
      const monthNames = ['January','February','March','April','May','June','July','August','September','October','November','December'];
      return {
        startDate: `${year}-${pad(monthNum)}-01 00:00:00`,
        endDate: `${year}-${pad(monthNum)}-${pad(lastDay)} 23:59:59.999`,
        label: `${monthNames[monthNum - 1]} ${year}`,
      };
    }
  }

  if (filter.startDate && filter.endDate) {
    return {
      startDate: filter.startDate.includes(' ') ? filter.startDate : `${filter.startDate} 00:00:00`,
      endDate: filter.endDate.includes(' ') ? filter.endDate : `${filter.endDate} 23:59:59.999`,
      label: `${filter.startDate} to ${filter.endDate}`,
    };
  }

  return { startDate: null, endDate: null, label: 'All Available Data' };
}

/**
 * Fetch dynamic configuration settings (GST rate, Return filing charge).
 * Settings mahino nahi badalti, lekin har financials call 1-2 query
 * iske liye chalati thi (dashboard par 8 call = 8-16 query). 30 second
 * ka in-process cache — setting badle to aadhe minute me asar dikhega.
 */
const settingsCache = new Map<string, { at: number; value: { gstRate: number; returnFilingCharge: number } }>();
const SETTINGS_CACHE_MS = 30_000;
const settingsInFlight = new Map<string, Promise<{ gstRate: number; returnFilingCharge: number }>>();

async function getReconciliationSettings(platform: ReconPlatform = 'Meesho'): Promise<{ gstRate: number; returnFilingCharge: number }> {
  const hit = settingsCache.get(platform);
  if (hit && Date.now() - hit.at < SETTINGS_CACHE_MS) return hit.value;
  const pending = settingsInFlight.get(platform);
  if (pending) return pending;
  const request = fetchReconciliationSettings(platform).then(value => {
    settingsCache.set(platform, { at: Date.now(), value });
    return value;
  }).finally(() => settingsInFlight.delete(platform));
  settingsInFlight.set(platform, request);
  return request;
}

async function fetchReconciliationSettings(platform: ReconPlatform = 'Meesho'): Promise<{ gstRate: number; returnFilingCharge: number }> {
  let gstRate = 0.18; // Default 18%
  let returnFilingCharge = 0.0;

  try {
    const reconSettings = await sql`
      SELECT setting_key, setting_value FROM reconciliation_settings 
      WHERE platform = ${platform}
    `;

    for (const s of reconSettings) {
      if (s.setting_key === 'gst_rate' && s.setting_value !== null) {
        const val = Number(s.setting_value);
        // If stored as 18, convert to 0.18
        gstRate = val > 1 ? val / 100 : val;
      }
      if (s.setting_key === 'return_filing_charge' && s.setting_value !== null) {
        returnFilingCharge = Number(s.setting_value);
      }
    }

    // Check app_settings as fallback if gst_rate not in reconciliation_settings
    if (gstRate === 0.18) {
      const appSettings = await sql`
        SELECT setting_value FROM app_settings 
        WHERE setting_key = 'business_config'
      `;
      if (appSettings?.[0]?.setting_value?.gstRate) {
        const rate = Number(appSettings[0].setting_value.gstRate);
        gstRate = rate > 1 ? rate / 100 : rate;
      }
    }
  } catch (error) {
    console.warn('Could not read settings, using defaults (GST: 0.18, Filing: 0):', error);
  }

  return { gstRate, returnFilingCharge };
}


/**
 * Non-order settlement for the period: Amazon service-fee rows and
 * Myntra NOD rows imported under a NON-ORDER marker. The amount is net
 * cash (already after its own fees), so it joins settlement directly;
 * its TCS/TDS join the claimable-credit add-back like order rows.
 * Dated by payment date — the month the charge actually landed.
 */
export async function getNonOrderSettlement(
  accountId: string,
  filter?: ReconciliationDateFilter,
  platform: ReconPlatform = 'Meesho'
): Promise<{ amount: number; tcs: number; tds: number }> {
  if (platform === 'Meesho') return { amount: 0, tcs: 0, tds: 0 };
  const { startDate, endDate } = resolveDateFilter(filter);
  const isDateFiltered = startDate !== null && endDate !== null;
  try {
    const rows = isDateFiltered
      ? await sql`
          SELECT COALESCE(SUM(p.final_settlement_amount), 0)::numeric AS amount,
                 COALESCE(SUM(p.tcs), 0)::numeric AS tcs,
                 COALESCE(SUM(p.tds), 0)::numeric AS tds
          FROM reconciliation_payments_raw p
          JOIN reconciliation_uploads u ON p.upload_id = u.id
          WHERE u.account_id = ${accountId} AND u.platform = ${platform}
            AND p.sub_order_no LIKE 'NON-ORDER%'
            AND COALESCE(p.payment_date, p.created_at::date) >= ${startDate}::date
            AND COALESCE(p.payment_date, p.created_at::date) <= ${endDate}::date
        `
      : await sql`
          SELECT COALESCE(SUM(p.final_settlement_amount), 0)::numeric AS amount,
                 COALESCE(SUM(p.tcs), 0)::numeric AS tcs,
                 COALESCE(SUM(p.tds), 0)::numeric AS tds
          FROM reconciliation_payments_raw p
          JOIN reconciliation_uploads u ON p.upload_id = u.id
          WHERE u.account_id = ${accountId} AND u.platform = ${platform}
            AND p.sub_order_no LIKE 'NON-ORDER%'
        `;
    return {
      amount: round2(Number(rows[0]?.amount || 0)),
      tcs: round2(Number(rows[0]?.tcs || 0)),
      tds: round2(Number(rows[0]?.tds || 0)),
    };
  } catch (error) {
    console.warn('Non-order settlement query failed, treating as 0:', error);
    return { amount: 0, tcs: 0, tds: 0 };
  }
}

/**
 * Return filing charge on ONE basis everywhere: the configured charge
 * is a per-month rate. A month period charges 1 month, a custom range
 * charges the calendar months it touches, rolling 7/30/90-day windows
 * prorate by days/30, and All Time charges the months spanned by the
 * data. So All Time equals the sum of the monthly charges over the
 * same span (previously All Time charged once while each month in the
 * 6-month chart charged in full — the two never added up).
 */
export async function calculateReturnFilingCharge(
  accountId: string,
  filter?: ReconciliationDateFilter,
  platform: ReconPlatform = 'Meesho'
): Promise<{ monthlyRate: number; months: number; total: number }> {
  const settings = await getReconciliationSettings(platform);
  const monthlyRate = round2(settings.returnFilingCharge);
  if (!monthlyRate) return { monthlyRate: 0, months: 0, total: 0 };

  const { startDate, endDate } = resolveDateFilter(filter);
  let months: number;
  if (!filter || filter.range === 'all' || !startDate || !endDate) {
    // All Time: months from first to last transaction month in scope.
    try {
      const rows = await sql`
        SELECT MIN(COALESCE(order_date, created_at)) AS first_at,
               MAX(COALESCE(order_date, created_at)) AS last_at
        FROM reconciliation_transactions
        WHERE platform = ${platform} AND account_id = ${accountId}
      `;
      const first = rows[0]?.first_at;
      const last = rows[0]?.last_at;
      months =
        first && last
          ? monthsTouched(
              new Date(first).toISOString().slice(0, 10),
              new Date(last).toISOString().slice(0, 10)
            )
          : 0;
    } catch {
      months = 1;
    }
  } else if (filter.range === '7d' || filter.range === '30d' || filter.range === '90d') {
    const days = filter.range === '7d' ? 7 : filter.range === '30d' ? 30 : 90;
    months = round2(days / 30);
  } else {
    months = monthsTouched(startDate, endDate);
  }
  return { monthlyRate, months, total: round2(Math.abs(monthlyRate) * months) };
}

/**
 * SKUs selling in the period with no configured cost. Their purchase
 * cost counts as ₹0, so headline profit is overstated by an unknown
 * amount — surfaced as a warning next to the profit figure.
 */
export async function getPendingCostWarning(
  accountId: string,
  filter?: ReconciliationDateFilter,
  platform: ReconPlatform = 'Meesho'
): Promise<PendingCostWarning> {
  const empty: PendingCostWarning = {
    skuCount: 0, skus: [], orderUnits: 0, settlementAmount: 0,
  };
  const { startDate, endDate } = resolveDateFilter(filter);
  const isDateFiltered = startDate !== null && endDate !== null;
  try {
    const rows = isDateFiltered
      ? await sql`
          SELECT t.sku,
                 COALESCE(SUM(t.quantity), 0)::numeric AS units,
                 COALESCE(SUM(t.payment), 0)::numeric AS settlement,
                 COUNT(*) OVER() AS total_skus,
                 COALESCE(SUM(SUM(t.quantity)) OVER(), 0)::numeric AS total_units,
                 COALESCE(SUM(SUM(t.payment)) OVER(), 0)::numeric AS total_settlement
          FROM reconciliation_transactions t
          LEFT JOIN reconciliation_sku_master m
            ON m.account_id = t.account_id
           AND LOWER(TRIM(m.sku)) = LOWER(TRIM(t.sku))
          WHERE t.platform = ${platform} AND t.account_id = ${accountId}
            AND LOWER(COALESCE(NULLIF(t.live_order_status, ''), t.status))
                IN ('delivered', 'exchange', 'shipped')
            AND (m.id IS NULL OR m.cost_status <> 'configured')
            AND COALESCE(t.order_date, t.created_at) >= ${startDate}::timestamp
            AND COALESCE(t.order_date, t.created_at) <= ${endDate}::timestamp
          GROUP BY t.sku
          ORDER BY settlement DESC
          LIMIT 10
        `
      : await sql`
          SELECT t.sku,
                 COALESCE(SUM(t.quantity), 0)::numeric AS units,
                 COALESCE(SUM(t.payment), 0)::numeric AS settlement,
                 COUNT(*) OVER() AS total_skus,
                 COALESCE(SUM(SUM(t.quantity)) OVER(), 0)::numeric AS total_units,
                 COALESCE(SUM(SUM(t.payment)) OVER(), 0)::numeric AS total_settlement
          FROM reconciliation_transactions t
          LEFT JOIN reconciliation_sku_master m
            ON m.account_id = t.account_id
           AND LOWER(TRIM(m.sku)) = LOWER(TRIM(t.sku))
          WHERE t.platform = ${platform} AND t.account_id = ${accountId}
            AND LOWER(COALESCE(NULLIF(t.live_order_status, ''), t.status))
                IN ('delivered', 'exchange', 'shipped')
            AND (m.id IS NULL OR m.cost_status <> 'configured')
          GROUP BY t.sku
          ORDER BY settlement DESC
          LIMIT 10
        `;
    if (!rows || rows.length === 0) return empty;
    return {
      skuCount: Math.round(Number(rows[0].total_skus || rows.length)),
      skus: rows.map((r: any) => String(r.sku || '')).filter(Boolean),
      orderUnits: Math.round(Number(rows[0].total_units || 0)),
      settlementAmount: round2(Number(rows[0].total_settlement || 0)),
    };
  } catch (error) {
    console.warn('Pending-cost warning query failed:', error);
    return empty;
  }
}

/**
 * Calculate complete Financial Summary for Meesho Reconciliation
 * Strictly scoped to the authenticated account and requested date range.
 */
export async function calculateReconciliationFinancials(
  accountId: string,
  filter?: ReconciliationDateFilter,
  platform: ReconPlatform = 'Meesho'
): Promise<FinancialSummary> {
  if (!accountId) {
    throw new Error('Account context missing for financial calculation');
  }

  const dateRange = resolveDateFilter(filter);
  const { startDate, endDate, label } = dateRange;
  const isDateFiltered = startDate !== null && endDate !== null;

  // 1. Transaction Aggregation
  // Scoped to account via direct account_id OR joined through upload records
  // Date filtering applies to order_date (fallback: created_at)
  const txQuery = isDateFiltered
    ? sql`
        SELECT 
          COALESCE(SUM(quantity), 0)::numeric AS total_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'delivered'), 0)::numeric AS delivered_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'shipped'), 0)::numeric AS shipped_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'exchange'), 0)::numeric AS exchange_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'return'), 0)::numeric AS return_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'rto'), 0)::numeric AS rto_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) IN ('cancel', 'cancelled')), 0)::numeric AS cancel_orders,

          -- Awaiting Payment: Delivered orders where payment is 0 or null
          COALESCE(COUNT(*) FILTER (
            WHERE (LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'delivered') 
              AND (payment IS NULL OR payment = 0)
          ), 0)::numeric AS awaiting_payment,

          COALESCE(SUM(payment), 0)::numeric AS settlement_amount,
          COALESCE(SUM(quantity_cost), 0)::numeric AS purchase_cost,
          COALESCE(SUM(packaging), 0)::numeric AS packaging_cost,
          COALESCE(SUM(shipping_cost), 0)::numeric AS shipping_cost,
          COALESCE(SUM(return_shipping_cost), 0)::numeric AS return_shipping_cost,
          COALESCE(SUM(tcs), 0)::numeric AS total_tcs,
          COALESCE(SUM(tds), 0)::numeric AS total_tds,
          COALESCE(SUM(claim_amount), 0)::numeric AS total_claims,
          COALESCE(SUM(recovery_amount), 0)::numeric AS total_recovery,
          COALESCE(SUM(fixed_fee), 0)::numeric AS total_fixed_fee,
          COALESCE(SUM(platform_commission), 0)::numeric AS total_commission,
          COALESCE(SUM(warehousing_fee), 0)::numeric AS total_warehousing_fee,

          -- AOV: Average of Upload Payments column P (Total Sale Amount > 0 and status is valid/nonblank)
          COALESCE(AVG(total_sale_amount) FILTER (
            WHERE total_sale_amount > 0 AND status IS NOT NULL AND status != ''
          ), 0)::numeric AS average_order_value,

          -- Order-level Working Sheet Profit
          COALESCE(SUM(profit), 0)::numeric AS working_sheet_profit_total,

          -- Sample claim/recovery reasons (pehle alag query thi,
          -- ab isi query me — ek round trip kam, value wahi)
          (SELECT claim_reason FROM reconciliation_transactions WHERE claim_reason IS NOT NULL AND claim_reason != '' LIMIT 1) AS claim_reason,
          (SELECT recovery_reason FROM reconciliation_transactions WHERE recovery_reason IS NOT NULL AND recovery_reason != '' LIMIT 1) AS recovery_reason
        FROM reconciliation_transactions t
        WHERE t.platform = ${platform}
          AND (
            t.account_id = ${accountId}
            OR t.source_order_id IN (
              SELECT o.id FROM reconciliation_orders_raw o 
              JOIN reconciliation_uploads u ON o.upload_id = u.id 
              WHERE u.account_id = ${accountId}
            )
            OR t.source_payment_id IN (
              SELECT p.id FROM reconciliation_payments_raw p 
              JOIN reconciliation_uploads u ON p.upload_id = u.id 
              WHERE u.account_id = ${accountId}
            )
          )
          AND (
            (t.order_date IS NOT NULL AND t.order_date >= ${startDate}::timestamp AND t.order_date <= ${endDate}::timestamp)
            OR (
              t.order_date IS NULL AND (
                (t.created_at >= ${startDate}::timestamp AND t.created_at <= ${endDate}::timestamp)
                OR t.source_payment_id IN (
                  SELECT p.id FROM reconciliation_payments_raw p 
                  WHERE p.payment_date >= ${startDate}::date AND p.payment_date <= ${endDate}::date
                )
              )
            )
          )
      `
    : sql`
        SELECT 
          COALESCE(SUM(quantity), 0)::numeric AS total_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'delivered'), 0)::numeric AS delivered_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'shipped'), 0)::numeric AS shipped_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'exchange'), 0)::numeric AS exchange_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'return'), 0)::numeric AS return_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'rto'), 0)::numeric AS rto_orders,
          COALESCE(SUM(quantity) FILTER (WHERE LOWER(COALESCE(NULLIF(live_order_status, ''), status)) IN ('cancel', 'cancelled')), 0)::numeric AS cancel_orders,

          -- Awaiting Payment: Delivered orders where payment is 0 or null
          COALESCE(COUNT(*) FILTER (
            WHERE (LOWER(COALESCE(NULLIF(live_order_status, ''), status)) = 'delivered') 
              AND (payment IS NULL OR payment = 0)
          ), 0)::numeric AS awaiting_payment,

          COALESCE(SUM(payment), 0)::numeric AS settlement_amount,
          COALESCE(SUM(quantity_cost), 0)::numeric AS purchase_cost,
          COALESCE(SUM(packaging), 0)::numeric AS packaging_cost,
          COALESCE(SUM(shipping_cost), 0)::numeric AS shipping_cost,
          COALESCE(SUM(return_shipping_cost), 0)::numeric AS return_shipping_cost,
          COALESCE(SUM(tcs), 0)::numeric AS total_tcs,
          COALESCE(SUM(tds), 0)::numeric AS total_tds,
          COALESCE(SUM(claim_amount), 0)::numeric AS total_claims,
          COALESCE(SUM(recovery_amount), 0)::numeric AS total_recovery,
          COALESCE(SUM(fixed_fee), 0)::numeric AS total_fixed_fee,
          COALESCE(SUM(platform_commission), 0)::numeric AS total_commission,
          COALESCE(SUM(warehousing_fee), 0)::numeric AS total_warehousing_fee,

          -- AOV: Average of Upload Payments column P (Total Sale Amount > 0 and status is valid/nonblank)
          COALESCE(AVG(total_sale_amount) FILTER (
            WHERE total_sale_amount > 0 AND status IS NOT NULL AND status != ''
          ), 0)::numeric AS average_order_value,

          -- Order-level Working Sheet Profit
          COALESCE(SUM(profit), 0)::numeric AS working_sheet_profit_total,

          -- Sample claim/recovery reasons (pehle alag query thi,
          -- ab isi query me — ek round trip kam, value wahi)
          (SELECT claim_reason FROM reconciliation_transactions WHERE claim_reason IS NOT NULL AND claim_reason != '' LIMIT 1) AS claim_reason,
          (SELECT recovery_reason FROM reconciliation_transactions WHERE recovery_reason IS NOT NULL AND recovery_reason != '' LIMIT 1) AS recovery_reason
        FROM reconciliation_transactions t
        WHERE t.platform = ${platform}
          AND (
            t.account_id = ${accountId}
            OR t.source_order_id IN (
              SELECT o.id FROM reconciliation_orders_raw o 
              JOIN reconciliation_uploads u ON o.upload_id = u.id 
              WHERE u.account_id = ${accountId}
            )
            OR t.source_payment_id IN (
              SELECT p.id FROM reconciliation_payments_raw p 
              JOIN reconciliation_uploads u ON p.upload_id = u.id 
              WHERE u.account_id = ${accountId}
            )
          )
      `;

  // 2. Total Sales (Invoice) from Upload Orders Raw
  // Column L: Supplier Discounted Price (Incl GST and Commission)
  // Strictly joined to active reconciliation transactions to mirror Working Sheet 1-to-1 parity
  // Flipkart/Amazon/Myntra order reports carry no sale price; the sale
  // amount lives on the settlement rows, stored per transaction.
  const salesQuery = platform !== 'Meesho'
    ? (isDateFiltered
      ? sql`
        SELECT COALESCE(SUM(t.total_sale_amount), 0)::numeric AS total_sales_invoice
        FROM reconciliation_transactions t
        WHERE t.platform = ${platform}
          AND t.account_id = ${accountId}
          AND (
            (t.order_date IS NOT NULL AND t.order_date >= ${startDate}::timestamp AND t.order_date <= ${endDate}::timestamp)
            OR (t.order_date IS NULL AND t.created_at >= ${startDate}::timestamp AND t.created_at <= ${endDate}::timestamp)
          )
      `
      : sql`
        SELECT COALESCE(SUM(t.total_sale_amount), 0)::numeric AS total_sales_invoice
        FROM reconciliation_transactions t
        WHERE t.platform = ${platform}
          AND t.account_id = ${accountId}
      `)
    : isDateFiltered
    ? sql`
        SELECT COALESCE(SUM(o.supplier_discounted_price), 0)::numeric AS total_sales_invoice
        FROM reconciliation_orders_raw o
        JOIN reconciliation_transactions t ON (t.order_source_id = o.id OR t.source_order_id = o.id)
        WHERE t.platform = ${platform}
          AND t.account_id = ${accountId}
          AND (
            (t.order_date IS NOT NULL AND t.order_date >= ${startDate}::timestamp AND t.order_date <= ${endDate}::timestamp)
            OR (t.order_date IS NULL AND t.created_at >= ${startDate}::timestamp AND t.created_at <= ${endDate}::timestamp)
          )
      `
    : sql`
        SELECT COALESCE(SUM(o.supplier_discounted_price), 0)::numeric AS total_sales_invoice
        FROM reconciliation_orders_raw o
        JOIN reconciliation_transactions t ON (t.order_source_id = o.id OR t.source_order_id = o.id)
        WHERE t.platform = ${platform}
          AND t.account_id = ${accountId}
      `;

  // 3. Total Ads Cost from RM Ads Raw
  // Column H: Total Ads Cost
  // Scoped to latest completed RM Ads upload for this account
  const adsQuery = isDateFiltered
    ? sql`
        SELECT COALESCE(SUM(a.total_ads_cost), 0)::numeric AS total_ads_cost
        FROM reconciliation_rm_ads_raw a
        WHERE a.platform = ${platform}
          AND (
            a.account_id = ${accountId}
            OR a.upload_id IN (
              SELECT id FROM reconciliation_uploads 
              WHERE account_id = ${accountId}
            )
          )
          AND COALESCE(a.deduction_date, a.ad_date, a.created_at::date) >= ${startDate}::date
          AND COALESCE(a.deduction_date, a.ad_date, a.created_at::date) <= ${endDate}::date
      `
    : sql`
        SELECT COALESCE(SUM(a.total_ads_cost), 0)::numeric AS total_ads_cost
        FROM reconciliation_rm_ads_raw a
        WHERE a.platform = ${platform}
          AND (
            a.account_id = ${accountId}
            OR a.upload_id IN (
              SELECT id FROM reconciliation_uploads 
              WHERE account_id = ${accountId}
            )
          )
      `;

  // Execute queries in parallel
  const [txRes, salesRes, adsRes, settings, nonOrder, filing, pendingCost] =
    await Promise.all([
      txQuery,
      salesQuery,
      adsQuery,
      getReconciliationSettings(platform),
      getNonOrderSettlement(accountId, filter, platform),
      calculateReturnFilingCharge(accountId, filter, platform),
      getPendingCostWarning(accountId, filter, platform),
    ]);

  const txData = txRes[0] || {};
  const totalSalesInvoice = round2(Number(salesRes[0]?.total_sales_invoice || 0));
  const rawAdsCost = Number(adsRes[0]?.total_ads_cost || 0);

  // --------------------------------------------------
  // 5. Compute Order Breakdown
  // --------------------------------------------------
  // Total Orders = SUM(quantity) as per workbook Final!D8
  const totalOrders = Math.round(Number(txData.total_orders || 0));
  const deliveredOrders = Math.round(Number(txData.delivered_orders || 0));
  const shippedOrders = Math.round(Number(txData.shipped_orders || 0));
  const exchangeOrders = Math.round(Number(txData.exchange_orders || 0));
  const returnOrders = Math.round(Number(txData.return_orders || 0));
  const rtoOrders = Math.round(Number(txData.rto_orders || 0));
  const cancelOrders = Math.round(Number(txData.cancel_orders || 0));
  const awaitingPayment = Math.round(Number(txData.awaiting_payment || 0));

  // Net Orders: Workbook D20 = SUM(E8+E11+D14+E14+D17)-D17-E14 = Delivered + Exchange + Return
  const netOrders = deliveredOrders + exchangeOrders + returnOrders;

  // Percentage rates (guarding against division by zero)
  const deliveredRate = totalOrders > 0 ? round2((deliveredOrders / totalOrders) * 100) : 0;
  const shippedRate = totalOrders > 0 ? round2((shippedOrders / totalOrders) * 100) : 0;
  const exchangeRate = totalOrders > 0 ? round2((exchangeOrders / totalOrders) * 100) : 0;
  const returnRate = totalOrders > 0 ? round2((returnOrders / totalOrders) * 100) : 0;
  const rtoRate = totalOrders > 0 ? round2((rtoOrders / totalOrders) * 100) : 0;
  const cancelRate = totalOrders > 0 ? round2((cancelOrders / totalOrders) * 100) : 0;

  const orders: OrderStatusBreakdown = {
    totalOrders,
    deliveredOrders,
    deliveredRate,
    shippedOrders,
    shippedRate,
    exchangeOrders,
    exchangeRate,
    returnOrders,
    returnRate,
    rtoOrders,
    rtoRate,
    cancelOrders,
    cancelRate,
    awaitingPayment,
    netOrders,
  };

  // --------------------------------------------------
  // 6. Compute Cost & Expense Metrics
  // --------------------------------------------------
  // Settlement includes non-order net cash (Amazon service fee / Myntra
  // NOD) so it matches the bank credit and profit carries those charges.
  const settlementAmount = round2(
    Number(txData.settlement_amount || 0) + nonOrder.amount
  );

  // Purchase Cost: Workbook Final!A11 = -ABS(SUM(Working Sheet G))
  const purchaseCost = -Math.abs(round2(Number(txData.purchase_cost || 0)));

  // Packaging Cost: Workbook Final!B11 = -ABS(SUM(Working Sheet H))
  const packagingCost = -Math.abs(round2(Number(txData.packaging_cost || 0)));

  // Preserve source signs for fees and taxes
  const shippingCost = round2(Number(txData.shipping_cost || 0));
  const returnShippingCost = round2(Number(txData.return_shipping_cost || 0));
  const tcs = round2(Number(txData.total_tcs || 0) + nonOrder.tcs);
  const tds = round2(Number(txData.total_tds || 0) + nonOrder.tds);
  const claims = round2(Number(txData.total_claims || 0));
  const recoveryFees = round2(Number(txData.total_recovery || 0));
  const fixedFee = round2(Number(txData.total_fixed_fee || 0));
  const meeshoCommission = round2(Number(txData.total_commission || 0));
  const warehousingFee = round2(Number(txData.total_warehousing_fee || 0));

  // Ads Cost: Preserve source sign (negative in workbook)
  const adsCost = rawAdsCost > 0 ? -rawAdsCost : round2(rawAdsCost);

  // Period total on the shared per-month basis (see
  // calculateReturnFilingCharge) — All Time and monthly views add up.
  const returnFilingCharge = filing.total;
  const gstRate = settings.gstRate;
  const gstInputAmount = gstRate > 0 ? round2(totalSalesInvoice * gstRate / (1 + gstRate)) : 0;
  const averageOrderValue = round2(Number(txData.average_order_value || 0));

  const costs: FinancialCostMetrics = {
    purchaseCost,
    packagingCost,
    shippingCost,
    returnShippingCost,
    tcs,
    tds,
    claims,
    claimReason: txData.claim_reason || null,
    recoveryFees,
    recoveryReason: txData.recovery_reason || null,
    fixedFee,
    meeshoCommission,
    warehousingFee,
    adsCost,
    returnFilingCharge,
    returnFilingMonthlyCharge: filing.monthlyRate,
    returnFilingMonths: filing.months,
    nonOrderSettlement: nonOrder.amount,
  };

  // --------------------------------------------------
  // 7. Payout / Net Profit Calculation
  // --------------------------------------------------
  // Workbook Final!A24:
  // A24 = B8 - B20 - (-A11) - (-B11) - (-G6) - (-H6) - (-H9) - (-G12) - (-H12)
  // Deducting positive expenses from settlement:
  // Meesho keeps the exact workbook formula. Flipkart/Amazon/Myntra
  // settlement amounts are already net of commission, fixed and
  // logistics fees, so profit follows the researched method:
  // settlement - purchase - packaging - ads (+ TCS/TDS added back below).
  // Subtracting those fees again would double-count them.
  const a24NetCashflow =
    platform === 'Meesho'
      ? round2(
          settlementAmount
            - Math.abs(returnFilingCharge)
            - Math.abs(purchaseCost)
            - Math.abs(packagingCost)
            - Math.abs(adsCost)
            - Math.abs(recoveryFees)
            - Math.abs(fixedFee)
            - Math.abs(meeshoCommission)
            - Math.abs(warehousingFee)
        )
      : round2(
          settlementAmount
            - Math.abs(returnFilingCharge)
            - Math.abs(purchaseCost)
            - Math.abs(packagingCost)
            - Math.abs(adsCost)
        );

  // Workbook Final!A23 / B23:
  // B23 = G9 + (-A17) + (-B17) + A24
  // Claims + TCS credit + TDS credit + A24
  // Claims/SPF credits are already inside Flipkart/Amazon/Myntra
  // settlement rows, so only Meesho adds claims on top. TCS/TDS are
  // claimable tax credits on every platform and are added back.
  const finalPayoutNetProfit = round2(
    (platform === 'Meesho' ? claims : 0)
      + Math.abs(tcs)
      + Math.abs(tds)
      + a24NetCashflow
  );

  const orderLevelWorkingSheetProfit = round2(Number(txData.working_sheet_profit_total || 0));

  return {
    period: {
      from: startDate,
      to: endDate,
      label,
    },
    totalSalesInvoice,
    settlementAmount,
    averageOrderValue,
    gstRate,
    gstInputAmount,
    orders,
    costs,
    pendingCost,
    orderLevelWorkingSheetProfit,
    a24NetCashflow,
    finalPayoutNetProfit,
  };
}

