/**
 * Month-wise + platform-wise reconciliation parity audit (offline).
 *
 * Runs the exact production pipeline logic (csv-parser + row-processor
 * + row-hash dedupe + payment pivot + working-sheet status/cost rules
 * + financial-calculator profit formula) against the downloaded panel
 * report files, and compares every month against independent raw sums
 * taken straight from the sheet columns.
 *
 * Month attribution matches the CRM financials: orders, settlement and
 * profit are grouped by ORDER month (a November order settled in
 * December counts in November), ads by deduction month. Sheet columns
 * below are grouped by FILE month, so a month can differ from the CRM
 * column while the all-time totals match exactly.
 *
 * Usage: npx tsx src/lib/reconciliation/validate-monthly-parity.ts [baseDir]
 * baseDir defaults to ~/workspace and must contain meesho-recon/,
 * flipkart-recon/ and amazon-recon/ report folders.
 */

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  parseCSV,
  findOrderColumns,
  findPaymentColumns,
  findAdsColumns,
  parseNumeric,
} from './csv-parser';
import { processRowData } from './row-processor';
import { calculateRowHash } from './importer';
import { normalizeReconciliationStatus } from './status-normalizer';
import type { ReconPlatform } from './platform';
import { knownSkuCost } from './sku-cost-defaults';

const baseDir = process.argv[2] || path.join(os.homedir(), 'workspace');
const MONTHS = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];

interface FileSpec { month: string; type: 'order' | 'payment' | 'ads'; file: string }

const PLATFORM_FILES: Record<string, FileSpec[]> = {
  Meesho: [
    ...['08', '09', '10', '11', '12'].map((m) => ({ month: `2026-${m}`, type: 'order' as const, file: `meesho-recon/orders-${['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'][+m - 1]}-2026.csv` })),
    ...['09', '10', '11', '12'].map((m) => ({ month: `2026-${m}`, type: 'payment' as const, file: `meesho-recon/payments-${['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'][+m - 1]}-2026.csv` })),
    ...['09', '10', '11', '12'].map((m) => ({ month: `2026-${m}`, type: 'ads' as const, file: `meesho-recon/ads-${['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'][+m - 1]}-2026.csv` })),
  ],
  Flipkart: ['10', '11', '12'].flatMap((m) => [
    { month: `2026-${m}`, type: 'order' as const, file: `flipkart-recon/flipkart-lifestyle-orders-2026-${m}.csv` },
    { month: `2026-${m}`, type: 'payment' as const, file: `flipkart-recon/flipkart-lifestyle-settled-2026-${m}.csv` },
    { month: `2026-${m}`, type: 'ads' as const, file: `flipkart-recon/flipkart-lifestyle-ads-2026-${m}.csv` },
  ]),
  Amazon: [
    { month: '2026-11', type: 'order', file: 'amazon-recon/amazon-lifestyle-orders-2026-11.csv' },
    { month: '2026-11', type: 'payment', file: 'amazon-recon/amazon-lifestyle-transactions-2026-11.csv' },
  ],
};

// Raw sheet columns summed independently of the CRM column mapping.
const SHEET_COLUMNS: Record<string, Record<string, string[]>> = {
  Meesho: {
    order: ['Quantity'],
    payment: ['Final Settlement Amount'],
    ads: ['Total Ads Cost'],
  },
  Flipkart: {
    order: ['quantity'],
    payment: ['Bank Settlement Value (Rs.) = SUM(J:R)'],
    ads: ['Wallet Redeem Reversal (Rs.)'],
  },
  Amazon: {
    order: ['quantity'],
    payment: ['total'],
    ads: [],
  },
};

function monthOf(value: any): string {
  if (!value) return 'unknown';
  const d = new Date(value);
  if (!isNaN(d.getTime())) {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
  }
  const m = String(value).match(/(\d{4})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}` : 'unknown';
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

interface MonthAgg {
  orders: number; settlement: number; ads: number; profit: number;
  purchase: number; packaging: number; tcs: number; tds: number;
  claims: number; recovery: number; fixedFee: number; commission: number;
  warehousing: number;
}
const emptyAgg = (): MonthAgg => ({
  orders: 0, settlement: 0, ads: 0, profit: 0, purchase: 0, packaging: 0,
  tcs: 0, tds: 0, claims: 0, recovery: 0, fixedFee: 0, commission: 0, warehousing: 0,
});

for (const platform of Object.keys(PLATFORM_FILES) as ReconPlatform[]) {
  const sheet: Record<string, { orders: number; settlement: number; ads: number }> = {};
  for (const m of MONTHS) sheet[m] = { orders: 0, settlement: 0, ads: 0 };

  const seenHashes = new Set<string>();
  const orders: any[] = [];
  const payments: any[] = [];
  const adsRows: any[] = [];
  let duplicates = 0;
  const unknownSkus = new Map<string, number>();

  for (const spec of PLATFORM_FILES[platform]) {
    const full = path.join(baseDir, spec.file);
    if (!fs.existsSync(full)) continue;
    const text = fs.readFileSync(full, 'utf8');
    const parsed = parseCSV(text, spec.type, platform);

    // Independent sheet sums straight from the named columns.
    for (const col of SHEET_COLUMNS[platform][spec.type]) {
      const idx = parsed.headers.findIndex((h) => h.trim() === col);
      if (idx < 0) continue;
      let sum = 0;
      for (const row of parsed.rows) {
        // Amazon transfer rows carry no order id; CRM skips them.
        if (platform === 'Amazon' && spec.type === 'payment') {
          const oidIdx = parsed.headers.findIndex((h) => h.trim().toLowerCase() === 'order id');
          if (!String(row.values[oidIdx] || '').trim()) continue;
        }
        sum += parseNumeric(row.values[idx]) || 0;
      }
      if (spec.type === 'order') sheet[spec.month].orders += sum;
      if (spec.type === 'payment') sheet[spec.month].settlement += sum;
      if (spec.type === 'ads') sheet[spec.month].ads += Math.abs(sum);
    }

    const mapping =
      spec.type === 'order' ? findOrderColumns(parsed.headers)
      : spec.type === 'payment' ? findPaymentColumns(parsed.headers)
      : findAdsColumns(parsed.headers);

    for (const row of parsed.rows) {
      const processed = processRowData(row, mapping, spec.type, platform, parsed.headers);
      if (!processed) continue;
      const hash = calculateRowHash(spec.type, processed.data, platform);
      if (seenHashes.has(hash)) { duplicates++; continue; }
      seenHashes.add(hash);
      if (spec.type === 'order') orders.push(processed.data);
      else if (spec.type === 'payment') payments.push(processed);
      else adsRows.push(processed.data);
    }
  }

  // Payment pivot (reconciliation-engine.generatePaymentPivot)
  const pivot = new Map<string, any>();
  for (const p of payments) {
    const d = p.data;
    const id = String(d.subOrderNo || '').trim();
    if (!id) continue;
    let rec = pivot.get(id);
    if (!rec) {
      rec = { payment: 0, status: '', tcs: 0, tds: 0, claims: 0, recovery: 0, fixedFee: 0, commission: 0, warehousing: 0 };
      pivot.set(id, rec);
    }
    rec.payment += Number(d.finalSettlementAmount) || 0;
    const rawStatus = String(p.raw['Live Order Status'] || d.liveOrderStatus || '').trim();
    const status = platform === 'Meesho' || !rawStatus
      ? rawStatus
      : (() => { const n = normalizeReconciliationStatus(rawStatus); return n === 'Unknown' ? '' : n; })();
    if (!rec.status && status) rec.status = status;
    rec.tcs += Number(d.tcs) || 0;
    rec.tds += Number(d.tds) || 0;
    rec.claims += Number(d.claims) || 0;
    rec.recovery += Number(d.recovery) || 0;
    rec.fixedFee += Number(d.fixedFee) || 0;
    rec.commission += Number(d.commission) || 0;
    rec.warehousing += Number(d.warehousingFee) || 0;
  }
  if (platform === 'Meesho') {
    for (const rec of pivot.values()) if (!rec.status) rec.status = 'Recovery';
  }

  // Working-sheet transactions grouped by order month
  const crm: Record<string, MonthAgg> = {};
  for (const m of MONTHS) crm[m] = emptyAgg();
  const orderIds = new Set<string>();
  for (const o of orders) {
    const id = String(o.subOrderNo || '').trim();
    orderIds.add(id);
    const month = monthOf(o.orderDate);
    const agg = crm[month] || (crm[month] = emptyAgg());
    const qty = Number(o.quantity) || 1;
    agg.orders += qty;
    const rec = pivot.get(id);
    let status: string;
    if (platform === 'Meesho') {
      status = rec ? rec.status : 'Cancel';
    } else if (rec && rec.status) {
      status = rec.status;
    } else {
      const os = normalizeReconciliationStatus(o.reasonForCredit);
      status = os !== 'Unknown' ? os : rec ? 'Shipped' : 'Cancel';
    }
    const cost = knownSkuCost(o.sku);
    if (cost === null) unknownSkus.set(o.sku, (unknownSkus.get(o.sku) || 0) + 1);
    const unitCost = cost ?? 0;
    if (!['RTO', 'Return', 'Cancel', 'Cancelled', 'Recovery'].includes(status)) {
      agg.purchase += unitCost * qty;
    }
    if (!['Cancel', 'Cancelled', 'Recovery'].includes(status)) {
      agg.packaging += 20 * (status === 'Exchange' ? 2 : 1) + (qty > 1 ? (qty - 1) * 5 : 0) - (status === 'RTO' ? 5 : 0);
    }
    if (rec) {
      agg.settlement += rec.payment;
      agg.tcs += rec.tcs; agg.tds += rec.tds; agg.claims += rec.claims;
      agg.recovery += rec.recovery; agg.fixedFee += rec.fixedFee;
      agg.commission += rec.commission; agg.warehousing += rec.warehousing;
    }
  }
  const orphanPayments = [...pivot.keys()].filter((id) => !orderIds.has(id));
  const orphanSettlement = orphanPayments.reduce((s, id) => s + pivot.get(id).payment, 0);

  for (const a of adsRows) {
    const month = monthOf(a.deductionDate);
    const agg = crm[month] || (crm[month] = emptyAgg());
    agg.ads += Math.abs(Number(a.totalAdsCost) || 0);
  }

  for (const m of Object.keys(crm)) {
    const a = crm[m];
    a.profit = platform === 'Meesho'
      ? a.claims + Math.abs(a.tcs) + Math.abs(a.tds) + a.settlement
        - a.purchase - a.packaging - a.ads
        - Math.abs(a.recovery) - Math.abs(a.fixedFee)
        - Math.abs(a.commission) - Math.abs(a.warehousing)
      : Math.abs(a.tcs) + Math.abs(a.tds) + a.settlement
        - a.purchase - a.packaging - a.ads;
  }

  console.log(`\n## ${platform} Lifestyle (duplicates skipped: ${duplicates}, orphan payments: ${orphanPayments.length} / ₹${round2(orphanSettlement)})`);
  console.log('| Month | Sheet orders | CRM orders | Sheet settlement (file month) | CRM settlement (order month) | Sheet ads | CRM ads | CRM profit (known costs) |');
  console.log('|---|---|---|---|---|---|---|---|');
  const tot = { so: 0, co: 0, ss: 0, cs: 0, sa: 0, ca: 0, cp: 0 };
  for (const m of MONTHS) {
    const s = sheet[m]; const c = crm[m] || emptyAgg();
    tot.so += s.orders; tot.co += c.orders; tot.ss += s.settlement; tot.cs += c.settlement;
    tot.sa += s.ads; tot.ca += c.ads; tot.cp += c.profit;
    console.log(`| ${m} | ${s.orders} | ${c.orders} | ₹${round2(s.settlement)} | ₹${round2(c.settlement)} | ₹${round2(s.ads)} | ₹${round2(c.ads)} | ₹${round2(c.profit)} |`);
  }
  console.log(`| TOTAL | ${tot.so} | ${tot.co} | ₹${round2(tot.ss)} | ₹${round2(tot.cs)} | ₹${round2(tot.sa)} | ₹${round2(tot.ca)} | ₹${round2(tot.cp)} |`);
  const comp = MONTHS.reduce((acc, m) => {
    const c = crm[m] || emptyAgg();
    acc.purchase += c.purchase; acc.packaging += c.packaging;
    acc.claims += c.claims; acc.tcs += c.tcs; acc.tds += c.tds;
    acc.recovery += c.recovery; acc.fixedFee += c.fixedFee;
    acc.commission += c.commission; acc.warehousing += c.warehousing;
    return acc;
  }, { purchase: 0, packaging: 0, claims: 0, tcs: 0, tds: 0, recovery: 0, fixedFee: 0, commission: 0, warehousing: 0 });
  console.log('Components:', Object.fromEntries(Object.entries(comp).map(([k, v]) => [k, round2(v)])));
  if (unknownSkus.size) {
    console.log('Unknown-cost SKUs:', [...unknownSkus.entries()].map(([k, v]) => `${k} (${v})`).join(', '));
  }
}
