import Papa from 'papaparse';
import type { ReconPlatform } from './platform';

/**
 * CSV Parser for Marketplace Reconciliation (Meesho, Flipkart, Amazon, Myntra)
 * Handles three file types per platform: Order, Payments/Settlement, Ads.
 * Column matching is flexible (exact match first, then guarded substring)
 * so standard panel report formats work even when headers vary slightly.
 */

export interface ParsedCSVRow {
  rowNumber: number;
  headers: string[];
  data: Record<string, any>;
  rawCSVLine?: string;
}

/**
 * Normalize header names for flexible matching
 * Removes extra whitespace, handles variations and quotes
 */
function normalizeHeader(header: string): string {
  return header
    .replace(/^["']|["']$/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const ORDER_SIGNATURES = [
  'reason for credit entry', 'sub order no', 'catalog id', 'order date',
  'order source', 'customer state', 'product name', 'sku', 'size', 'quantity',
  'supplier listed price', 'supplier discounted price', 'packet id'
];

const PAYMENT_SIGNATURES = [
  'sub order no', 'transaction id', 'final settlement amount', 'payment date',
  'total sale amount', 'live order status', 'supplier sku', 'dispatch date',
  'tcs', 'tds', 'shipping charge', 'commission'
];

const ADS_SIGNATURES = [
  'deduction duration', 'deduction date', 'campaign id', 'ad cost',
  'credits / waivers / discounts', 'total ads cost', 'gst', 'ad cost incl'
];

// Header signatures for the other marketplaces' standard panel reports.
// Flipkart: Orders report + order-wise Settlement report.
// Amazon: All Orders report (tab-delimited) + Settlement flat file /
//         Date Range Transaction report.
// Myntra: Orders report + Payment/Settlement report.
const PLATFORM_SIGNATURES: Record<string, Record<'order' | 'payment' | 'ads', string[]>> = {
  Flipkart: {
    order: [
      'order id', 'order item id', 'order date', 'sku', 'fsn', 'product',
      'quantity', 'selling price', 'invoice amount', 'order state', 'dispatch by'
    ],
    payment: [
      'order id', 'order item id', 'bank settlement value', 'sale amount',
      'marketplace fee', 'commission', 'shipping fee', 'settlement date',
      'tcs', 'tds', 'my share', 'protection fund'
    ],
    ads: [
      'campaign', 'date', 'spend', 'cost', 'impressions', 'clicks',
      // Settled Transactions workbook Ads sheet (wallet based)
      'wallet redeem', 'wallet topup', 'campaign / transaction id',
      'gst on ads fees', 'settlement value',
    ],
  },
  Amazon: {
    order: [
      'amazon-order-id', 'purchase-date', 'order-status', 'sku', 'product-name',
      'quantity', 'item-price', 'asin', 'fulfillment-channel'
    ],
    payment: [
      'settlement-id', 'transaction-type', 'order-id', 'total-amount',
      'product sales', 'selling fees', 'total', 'posted-date', 'sku',
      // Date Range Transaction report (space-separated headers, with a
      // definitions preamble above the real header row)
      'settlement id', 'order id', 'date/time', 'type',
      'total sales tax liable', 'promotional rebates',
    ],
    ads: ['campaign', 'date', 'spend', 'cost', 'impressions', 'clicks'],
  },
  Myntra: {
    order: [
      'order id', 'packet id', 'style id', 'sku', 'quantity', 'mrp',
      'order status', 'created date', 'article type'
    ],
    payment: [
      'order id', 'packet id', 'style id', 'net payable', 'settlement amount',
      'commission', 'logistics', 'tds', 'tcs', 'selling price', 'payment date'
    ],
    ads: ['campaign', 'date', 'spend', 'cost', 'impressions', 'clicks'],
  },
};

/**
 * Score a candidate row against source signatures
 */
function scoreRowForType(
  row: string[],
  type: 'order' | 'payment' | 'ads',
  platform: ReconPlatform = 'Meesho'
): number {
  if (!row || row.length === 0) return 0;
  const normalized = row.map(normalizeHeader).filter(Boolean);
  const signatures =
    platform !== 'Meesho' && PLATFORM_SIGNATURES[platform]
      ? PLATFORM_SIGNATURES[platform][type]
      : type === 'order'
      ? ORDER_SIGNATURES
      : type === 'payment'
      ? PAYMENT_SIGNATURES
      : ADS_SIGNATURES;
  let score = 0;

  for (const sig of signatures) {
    for (const cell of normalized) {
      if (cell === sig) {
        score += 2; // Exact match
        break;
      } else if (cell.includes(sig)) {
        // Negative guards to prevent cross-column misattribution
        if (sig === 'commission' && cell.includes('percentage')) continue;
        if (sig === 'shipping charge' && cell.includes('return')) continue;
        if (sig === 'ad cost' && cell.includes('incl')) continue;
        if (sig === 'price' && cell.includes('discounted')) continue;
        score += 1;
        break;
      }
    }
  }
  return score;
}

/**
 * Identify formula, calculation, or helper metadata rows in Meesho exports
 */
export function isFormulaOrMetadataRow(values: string[]): boolean {
  let formulaCount = 0;
  let nonEmptyCount = 0;
  for (const v of values) {
    const trimmed = String(v || '').trim();
    if (!trimmed) continue;
    nonEmptyCount++;
    if (trimmed.toLowerCase().includes('track which orders') || trimmed.toLowerCase().includes('formula')) {
      return true;
    }
    // Column-letter cells (A, B, AB) and letter expressions like
    // (A + B), P = L * 18 / 100. Dates, ids and amounts must NOT
    // match: Flipkart rows carry many N / NA / date / id cells and
    // were all being skipped as "formula" rows (0 rows imported).
    if (/^[A-Z]{1,2}$/.test(trimmed)) {
      formulaCount++;
    } else if (
      /^\(?[A-Z]{1,2}(\s*[+\-*/=]\s*\(?[A-Z0-9]{1,3}\)?)+\)?$/.test(trimmed)
    ) {
      formulaCount++;
    }
  }
  // A real formula/metadata row is almost entirely formula cells;
  // a data row only has a few N / NA style cells among real values.
  return formulaCount >= 3 && nonEmptyCount > 0 && formulaCount / nonEmptyCount >= 0.5;
}

/**
 * Parse CSV text into structured data using PapaParse with multi-row header detection
 * Correctly handles multi-row headers, group labels, metadata/formula rows, and RFC 4180 quotes
 */
export function parseCSV(
  csvText: string,
  expectedSourceType?: 'order' | 'payment' | 'ads',
  platform: ReconPlatform = 'Meesho'
): {
  headers: string[];
  rows: Array<{ rowNumber: number; values: string[]; parsed: Record<string, any> }>;
  rawLines: string[];
  detectedType: 'order' | 'payment' | 'ads' | 'unknown';
  headerRowIndex: number;
  dataStartRow: number;
  skippedMetadataRows: number;
} {
  if (!csvText || !csvText.trim()) {
    throw new Error('CSV file is empty');
  }

  // Remove UTF-8 BOM if present
  const cleanText = csvText.replace(/^\uFEFF/, '');

  // Amazon flat-file reports are tab-delimited; everything else is CSV.
  const firstLine = cleanText.split(/\r?\n/, 1)[0] || '';
  const delimiter =
    (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length
      ? '\t'
      : ',';

  const parseResult = Papa.parse<string[]>(cleanText, {
    skipEmptyLines: 'greedy',
    delimiter,
  });

  const allRows = parseResult.data;
  if (!allRows || allRows.length === 0) {
    throw new Error('CSV file is empty');
  }

  // 1. Determine header row index and source type across first candidate rows.
  // Amazon Date Range Transaction reports carry a 13-line definitions
  // preamble above the real header, so scan deeper than 10 rows.
  const candidateLimit = Math.min(25, allRows.length);
  let detectedType: 'order' | 'payment' | 'ads' | 'unknown' = expectedSourceType || 'unknown';
  let bestHeaderRowIndex = 0;
  let highestScore = 0;

  if (expectedSourceType) {
    for (let i = 0; i < candidateLimit; i++) {
      const score = scoreRowForType(allRows[i], expectedSourceType, platform);
      if (score > highestScore) {
        highestScore = score;
        bestHeaderRowIndex = i;
      }
    }
  } else {
    const types: Array<'order' | 'payment' | 'ads'> = ['order', 'payment', 'ads'];
    for (const t of types) {
      for (let i = 0; i < candidateLimit; i++) {
        const score = scoreRowForType(allRows[i], t, platform);
        if (score > highestScore) {
          highestScore = score;
          bestHeaderRowIndex = i;
          detectedType = t;
        }
      }
    }
  }

  const rawHeaders = allRows[bestHeaderRowIndex] || [];
  const headers = rawHeaders.map((h: any) =>
    h !== undefined && h !== null ? String(h).replace(/^["']|["']$/g, '').trim() : ''
  );

  if (headers.every((h: string) => h === '')) {
    throw new Error('CSV file is empty');
  }

  // 2. Parse data rows after the header, skipping formula/instruction metadata rows
  const rows: Array<{ rowNumber: number; values: string[]; parsed: Record<string, any> }> = [];
  const rawLines = cleanText.split(/\r?\n/).filter((line) => line.trim());
  let skippedMetadataRows = 0;

  for (let i = bestHeaderRowIndex + 1; i < allRows.length; i++) {
    const rawValues = allRows[i];
    if (!rawValues || (rawValues.length === 1 && String(rawValues[0]).trim() === '')) {
      continue;
    }

    const values = rawValues.map((v: any) =>
      v !== undefined && v !== null ? String(v).replace(/^["']|["']$/g, '').trim() : ''
    );

    // Filter out formula / metadata helper rows (e.g. Row 3 in Payments or RM Ads)
    if (isFormulaOrMetadataRow(values)) {
      skippedMetadataRows++;
      continue;
    }

    const parsed: Record<string, any> = {};
    headers.forEach((header: string, idx: number) => {
      parsed[header] = values[idx] || '';
    });

    rows.push({
      rowNumber: i + 1, // 1-indexed file line number
      values,
      parsed,
    });
  }

  return {
    headers,
    rows,
    rawLines,
    detectedType,
    headerRowIndex: bestHeaderRowIndex,
    dataStartRow: bestHeaderRowIndex + 1 + skippedMetadataRows + 1,
    skippedMetadataRows,
  };
}


/**
 * Shared flexible column matcher: exact header match first (alias order
 * matters — most specific first), then guarded substring match.
 */
function matchColumns(
  headers: string[],
  columnMappings: Record<string, string[]>,
  guards?: Record<string, (header: string) => boolean>
): Record<string, number> {
  const normalized = headers.map(normalizeHeader);
  const mapping: Record<string, number> = {};

  for (const [key, aliases] of Object.entries(columnMappings)) {
    for (const alias of aliases) {
      const idx = normalized.findIndex((h) => h === alias);
      if (idx !== -1) {
        mapping[key] = idx;
        break;
      }
    }
  }

  for (const [key, aliases] of Object.entries(columnMappings)) {
    if (mapping[key] !== undefined) continue;
    for (const alias of aliases) {
      const idx = normalized.findIndex((h) => {
        if (!h.includes(alias)) return false;
        if (guards && guards[key] && !guards[key](h)) return false;
        return true;
      });
      if (idx !== -1) {
        mapping[key] = idx;
        break;
      }
    }
  }

  return mapping;
}

/**
 * Map CSV headers for Order upload (Meesho, Flipkart, Amazon, Myntra).
 * Internal field names stay the Meesho ones so the rest of the pipeline
 * (importer, engine, financials) is platform-agnostic:
 * subOrderNo = item-level order id, supplierDiscountedPrice = sale price,
 * supplierListedPrice = MRP/list price, reasonForCredit = order status.
 */
export function findOrderColumns(headers: string[]): Record<string, number> {
  return matchColumns(
    headers,
    {
      reasonForCredit: [
        'reason for credit entry', 'order state', 'order-status', 'order status',
        'live order status', 'status', 'reason',
      ],
      subOrderNo: [
        'sub order no', 'order item id', 'amazon-order-id', 'packet id',
        'order-id', 'order id', 'sub order number', 'sub_order_no',
      ],
      catalogId: ['catalog id', 'fsn', 'asin', 'style id', 'catalog'],
      orderDate: [
        'order date', 'purchase-date', 'created date', 'order created date',
        'orderdate', 'date',
      ],
      orderSource: ['order source', 'sales channel', 'source'],
      customerState: ['customer state', 'ship-state', 'buyer state', 'order state (ship)'],
      productName: ['product name', 'product-name', 'product', 'article type', 'title', 'name'],
      sku: ['seller sku', 'supplier sku', 'sku id', 'product sku', 'sku', 'style id'],
      size: ['size', 'product size'],
      quantity: ['quantity-purchased', 'quantity', 'qty', 'units'],
      supplierListedPrice: [
        'supplier listed price', 'mrp', 'list price', 'listing price', 'supplier price',
      ],
      supplierDiscountedPrice: [
        'supplier discounted price', 'selling price per item', 'item-price',
        'total price', 'selling price', 'sale amount', 'customer paid amount',
        'invoice amount',
        'discounted price',
      ],
      packetId: ['packet id', 'tracking id', 'shipment id', 'packet', 'transaction id'],
    },
    {
      // 'order state' is Flipkart order status, never the customer state.
      customerState: (h) => !h.includes('order state'),
      supplierListedPrice: (h) => !h.includes('discounted'),
      sku: (h) => !h.includes('name'),
    }
  );
}

/**
 * Map CSV headers for Payment/Settlement upload (all platforms).
 * finalSettlementAmount = bank settlement / net payable / total amount.
 */
export function findPaymentColumns(headers: string[]): Record<string, number> {
  return matchColumns(
    headers,
    {
      subOrderNo: [
        'sub order no', 'order item id', 'amazon-order-id', 'packet id',
        'order release number', 'order release id',
        'order-id', 'order id', 'sub order number',
      ],
      orderNo: ['order no', 'order number'],
      orderDate: ['order date', 'purchase-date', 'created date'],
      dispatchDate: ['dispatch date', 'shipped date'],
      productName: ['product name', 'product-name', 'product', 'article type'],
      supplierSku: ['seller sku', 'supplier sku', 'sku'],
      catalogId: ['catalog id', 'fsn', 'asin', 'style id'],
      orderSource: ['order source', 'sales channel'],
      liveOrderStatus: [
        'live order status', 'type', 'order status', 'order state', 'event type',
        'return type', 'status',
      ],
      productGstPercent: ['product gst %', 'product gst percent', 'gst %'],
      listingPrice: ['listing price (incl. taxes)', 'listing price', 'mrp'],
      quantity: ['quantity-purchased', 'quantity', 'qty'],
      transactionId: [
        'transaction id', 'settlement-id', 'settlement id', 'neft id', 'utr',
        'payment reference', 'transaction',
      ],
      paymentDate: [
        'payment date', 'settlement date', 'posted-date', 'posted date',
        'date/time', 'date',
      ],
      finalSettlementAmount: [
        'final settlement amount', 'bank settlement value (rs.)',
        'bank settlement value', 'net payable amount', 'net payable',
        'settlement amount', 'net settlement amount', 'net settlement',
        'settled amount', 'payable amount', 'total-amount', 'total amount', 'total',
      ],
      priceType: ['price type', 'price-type'],
      totalSaleAmount: [
        'total sale amount (incl. shipping & gst)', 'total sale amount',
        'sale amount (rs.)', 'sale amount', 'product sales', 'gross amount',
        'customer paid amount', 'invoice amount', 'selling price',
      ],
      totalSaleReturnAmount: [
        'total sale return amount (incl. shipping & gst)',
        'total sale return amount', 'refund amount',
      ],
      fixedFee: [
        'fixed fee (incl. gst)', 'fixed fee (rs.)', 'fixed fee',
        'closing fee', 'collection fee (rs.)', 'collection fee',
      ],
      warehousingFee: [
        'warehousing fee (inc gst)', 'warehousing fee (incl. gst)',
        'warehousing fee', 'storage fee',
      ],
      returnPremium: ['return premium (incl gst)', 'return premium'],
      returnPremiumOfReturn: ['return premium (incl gst) of return', 'return premium of return'],
      commissionPercentage: [
        'meesho commission percentage', 'commission percentage', 'commission rate',
      ],
      commission: [
        'meesho commission (incl. gst)', 'meesho commission',
        'commission (rs.)', 'commission fee', 'commission amount', 'selling fees',
        'referral fee', 'commission', 'total marketplace fee (rs.)',
        'marketplace fee',
      ],
      goldPlatformFee: ['meesho gold platform fee (incl. gst)', 'meesho gold platform fee', 'gold platform fee'],
      mallPlatformFee: ['meesho mall platform fee (incl. gst)', 'meesho mall platform fee', 'mall platform fee'],
      returnShippingCharge: [
        'return shipping charge (incl. gst)', 'return shipping charge',
        'reverse shipping fee (rs.)', 'reverse shipping fee',
        'return shipping fee', 'return shipping', 'reverse logistics fee', 'reverse logistics',
      ],
      gstCompensation: ['gst compensation (prp shipping)', 'gst compensation'],
      shippingCharge: [
        'shipping charge (incl. gst)', 'shipping charge',
        'shipping fee (rs.)', 'shipping fee', 'total convenience commission',
        'logistics commission', 'logistics fee',
        'logistics charge', 'delivery charge', 'fba fees',
      ],
      otherSupportServiceCharges: [
        'other support service charges (excl. gst)',
        'other support service charges', 'other transaction fees',
        'taxes (gst on mp fees)', 'gst on mp fees', 'royalty charges',
      ],
      waivers: ['waivers (excl. gst)', 'waivers'],
      netOtherSupportServiceCharges: [
        'net other support service charges (excl. gst)',
        'net other support service charges',
      ],
      gstOnNetOtherSupportServiceCharges: ['gst on net other support service charges'],
      tcs: ['tcs'],
      tdsRate: ['tds rate %', 'tds rate'],
      tds: ['tds'],
      compensation: ['compensation'],
      claims: ['claims', 'protection fund', 'reimbursement'],
      recovery: ['recovery', 'recoveries', 'penalty'],
      compensationReason: ['compensation reason'],
      claimsReason: ['claims reason'],
      recoveryReason: ['recovery reason'],
    },
    {
      commission: (h) =>
        !h.includes('percentage') && !h.includes('rate'),
      // Flipkart "Product Cancellation Fee (Rs.)" is a fee, not a name.
      // Amazon "product sales" is an amount, not a name.
      productName: (h) =>
        !h.includes('fee') && !h.includes('cancellation') && !h.includes('sub category') &&
        !h.includes('sales'),
      shippingCharge: (h) => !h.includes('return') && !h.includes('reverse'),
      returnPremium: (h) => !h.includes('of return'),
      tcs: (h) => h === 'tcs' || h.startsWith('tcs ') || h.startsWith('tcs-'),
      tds: (h) => h === 'tds' || h.startsWith('tds '),
      finalSettlementAmount: (h) => !h.includes('sale'),
    }
  );
}

/**
 * Map CSV headers for Ads upload (Meesho RM Ads, Flipkart Ads,
 * Amazon Ads, Myntra Ads).
 */
export function findAdsColumns(headers: string[]): Record<string, number> {
  return matchColumns(
    headers,
    {
      deductionDuration: ['deduction duration', 'duration'],
      deductionDate: ['deduction date', 'payment date', 'date', 'start date', 'day'],
      campaignId: ['campaign id', 'campaign name', 'campaign'],
      // Flipkart Settled Transactions Ads sheet is wallet based:
      // "Wallet Redeem Reversal (Rs.)" = gross ads spend incl. GST
      // (redeem base + GST on Ads Fees) on redeem rows, 0 on wallet
      // topup rows. Topup is wallet funding, not spend, so counting
      // the reversal avoids double-counting topup + redeem.
      adCost: [
        'ad cost', 'wallet redeem reversal (rs.)', 'wallet redeem reversal',
        'spend', 'amount spent', 'cost',
      ],
      creditsWaivers: ['credits / waivers / discounts', 'credits/waivers/discounts'],
      adCostInclCredits: ['ad cost incl. credits/waivers/discounts', 'ad cost incl'],
      gst: ['gst'],
      totalAdsCost: [
        'total ads cost', 'wallet redeem reversal (rs.)',
        'wallet redeem reversal', 'total spend', 'spend', 'cost',
      ],
    },
    {
      adCost: (h) => !h.includes('incl'),
    }
  );
}

/**
 * Parse numeric value safely
 * Handles strings with surrounding quotes, commas, or currency symbols
 */
export function parseNumeric(value: any): number | null {
  if (value === null || value === undefined || value === '') {
    return null;
  }
  if (typeof value === 'number') {
    return isNaN(value) ? null : value;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/['",₹$]/g, '').trim();
    if (cleaned === '' || cleaned === '-' || cleaned.toLowerCase() === 'na' || cleaned.toLowerCase() === 'n/a') {
      return null;
    }
    const num = Number(cleaned);
    return isNaN(num) ? null : num;
  }
  const num = Number(value);
  return isNaN(num) ? null : num;
}

/**
 * Parse date value safely
 * Supports standard formats, ISO strings, and DD-MM-YYYY / DD/MM/YYYY
 */
export function parseDate(value: any): Date | null {
  if (!value) return null;
  if (value instanceof Date) {
    return isNaN(value.getTime()) ? null : value;
  }
  if (typeof value === 'string') {
    const cleaned = value.replace(/^["']|["']$/g, '').trim();
    if (!cleaned || cleaned === '-' || cleaned.toLowerCase() === 'null') {
      return null;
    }

    // DD-MM-YYYY / DD/MM/YYYY first: Indian panel reports use day-first,
    // but new Date('05/12/2026') reads it as US May 12.
    const dmyMatch = cleaned.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (dmyMatch) {
      const [, day, month, year] = dmyMatch;
      const date = new Date(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`);
      if (!isNaN(date.getTime())) return date;
    }

    // Direct parse (ISO and other unambiguous formats)
    const date = new Date(cleaned);
    if (!isNaN(date.getTime())) return date;
    return null;
  }
  const date = new Date(value);
  return isNaN(date.getTime()) ? null : date;
}

/**
 * Parse boolean value
 */
export function parseBoolean(value: any): boolean {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') {
    return ['true', 'yes', '1', 'y'].includes(value.toLowerCase());
  }
  return Boolean(value);
}

/**
 * Automatically detects the Meesho reconciliation file type across candidate rows
 */
export function detectCsvFileTypeFromRows(
  candidateRows: string[][],
  platform: ReconPlatform = 'Meesho'
): 'order' | 'payment' | 'ads' | 'unknown' {
  if (!candidateRows || candidateRows.length === 0) return 'unknown';

  let bestType: 'order' | 'payment' | 'ads' | 'unknown' = 'unknown';
  let highestScore = 0;

  const types: Array<'order' | 'payment' | 'ads'> = ['payment', 'ads', 'order'];
  const limit = Math.min(25, candidateRows.length);

  for (const t of types) {
    for (let i = 0; i < limit; i++) {
      const score = scoreRowForType(candidateRows[i], t, platform);
      if (score > highestScore) {
        highestScore = score;
        bestType = t;
      }
    }
  }

  return highestScore >= 2 ? bestType : 'unknown';
}

/**
 * Automatically detects the Meesho reconciliation file type based on CSV headers
 */
export function detectCsvFileType(
  headers: string[],
  platform: ReconPlatform = 'Meesho'
): 'order' | 'payment' | 'ads' | 'unknown' {
  return detectCsvFileTypeFromRows([headers], platform);
}

