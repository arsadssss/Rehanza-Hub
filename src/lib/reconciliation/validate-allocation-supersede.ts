/**
 * Pure-logic validation for reconciliation deeper fixes (no DB):
 * multi-SKU settlement allocation, corrected re-upload supersede keys,
 * non-order settlement rows, return filing month basis.
 * Run: npx tsx src/lib/reconciliation/validate-allocation-supersede.ts
 */

import { allocateProportional, filingMonthsForRange, monthsTouched } from './allocation';
import { splitPivotProportional, type PaymentPivotRecord } from './reconciliation-engine';
import {
  calculateNaturalKey,
  calculateRowHash,
  naturalKeyFromDbRow,
} from './importer';
import { processRowData, aggregateAmazonSettlementRows } from './row-processor';
import { findPaymentColumns } from './csv-parser';

let failures = 0;
function check(name: string, cond: boolean, detail?: unknown) {
  if (cond) {
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.error(`FAIL ${name}`, detail ?? '');
  }
}
const sum = (xs: number[]) => Math.round(xs.reduce((s, v) => s + v, 0) * 100) / 100;

// --- Proportional allocation sums exactly, remainder on largest ---
check('alloc 100 by 1:2', JSON.stringify(allocateProportional(100, [1, 2])) === '[33.33,66.67]');
check('alloc negative sums', sum(allocateProportional(-999.99, [300, 500, 200])) === -999.99);
check('alloc zero weights equal', sum(allocateProportional(10, [0, 0, 0])) === 10);
check('alloc single', allocateProportional(42.5, [7])[0] === 42.5);
check('alloc zero-weight gets 0', allocateProportional(50, [10, 0])[1] === 0);

// --- Multi-SKU pivot split: no double-count ---
const pivot: PaymentPivotRecord = {
  sub_order_no: 'ORD1', payment: 900, status: 'Delivered',
  shipping_cost: -90, return_shipping_cost: 0, tcs: -9, tds: -1,
  claim_amount: 0, claim_reason: null, recovery_amount: 0,
  recovery_reason: null, fixed_fee: -30, commission: -60,
  warehousing_fee: 0, total_sale_amount: 1000, listing_price: 1000,
};
const shares = splitPivotProportional(pivot, [600, 400]);
check('split payment 540/360', shares[0].payment === 540 && shares[1].payment === 360, shares);
check('split fees sum', sum(shares.map((x) => x.commission)) === -60);
check('split tcs sum', sum(shares.map((x) => x.tcs)) === -9);
check('split sale sum', sum(shares.map((x) => x.total_sale_amount)) === 1000);
check('split single unchanged', splitPivotProportional(pivot, [5])[0] === pivot);

// --- Supersede natural keys: corrected values keep identity ---
const orderOld = { subOrderNo: 'S1', sku: 'SKU-A', quantity: 1, supplierDiscountedPrice: 299 };
const orderNew = { subOrderNo: 'S1', sku: 'sku-a', quantity: 2, supplierDiscountedPrice: 279 };
check(
  'order corrected same natural key',
  calculateNaturalKey('order', orderOld) === calculateNaturalKey('order', orderNew)
);
check(
  'order corrected different hash',
  calculateRowHash('order', orderOld) !== calculateRowHash('order', orderNew)
);
check(
  'order different SKU different key',
  calculateNaturalKey('order', orderOld) !==
    calculateNaturalKey('order', { ...orderOld, sku: 'SKU-B' })
);

const payOld = {
  subOrderNo: 'ORD1', supplierSku: 'SKU-A', liveOrderStatus: 'Delivered',
  transactionId: 'NEFT1', paymentDate: '2026-12-05', finalSettlementAmount: 500,
};
const payNew = { ...payOld, finalSettlementAmount: 450, paymentDate: '05/12/2026' };
check(
  'payment corrected same natural key (date format normalized)',
  calculateNaturalKey('payment', payOld) === calculateNaturalKey('payment', payNew),
  [calculateNaturalKey('payment', payOld), calculateNaturalKey('payment', payNew)]
);
check(
  'payment corrected different hash (amount really hashed)',
  calculateRowHash('payment', payOld, 'Flipkart') !==
    calculateRowHash('payment', payNew, 'Flipkart')
);
check(
  'payment sale vs refund separate keys',
  calculateNaturalKey('payment', payOld) !==
    calculateNaturalKey('payment', { ...payOld, liveOrderStatus: 'Return' })
);
check(
  'payment DB row key matches processed key',
  naturalKeyFromDbRow('payment', {
    sub_order_no: 'ORD1',
    payment_reference: 'NEFT1',
    payment_date: '2026-12-05',
    raw_data: { 'Supplier SKU': 'SKU-A', 'Live Order Status': 'Delivered' },
  }) === calculateNaturalKey('payment', payOld)
);
check(
  'ads corrected cost same key',
  calculateNaturalKey('ads', {
    campaignId: 'C1', deductionDuration: '2026-12-01 to 2026-12-31',
    deductionDate: '2026-12-31', totalAdsCost: 100,
  }) ===
    naturalKeyFromDbRow('ads', {
      campaign_id: 'C1', deduction_duration: '2026-12-01',
      deduction_date: '2026-12-31',
    })
);

// --- Non-order rows kept; transfer/SplitNOD skipped ---
function paymentRow(headers: string[], values: string[], platform: any) {
  const parsed: Record<string, any> = {};
  headers.forEach((h, i) => (parsed[h] = values[i]));
  return processRowData(
    { rowNumber: 2, values, parsed },
    findPaymentColumns(headers),
    'payment',
    platform,
    headers
  );
}
const amazonHeaders = ['date/time', 'settlement id', 'type', 'order id', 'sku', 'description', 'total'];
const serviceFee = paymentRow(
  amazonHeaders,
  ['2026-12-05', 'SET1', 'Service Fee', '', '', 'Subscription fee', '-499'],
  'Amazon'
);
check('amazon service fee kept as non-order', !!serviceFee && serviceFee.data.isNonOrder === true, serviceFee);
check('amazon service fee amount', serviceFee?.data.finalSettlementAmount === -499);
const transfer = paymentRow(
  amazonHeaders,
  ['2026-12-06', 'SET1', 'Transfer', '', '', 'Bank transfer', '10000'],
  'Amazon'
);
check('amazon transfer skipped', transfer === null);

const myntraHeaders = ['Packet ID', 'Order ID', 'Status', 'Settled Amount', 'Payment Date', 'UTR', 'Comment'];
const nod = paymentRow(
  myntraHeaders,
  ['NOD', '', 'NOD', '-250', '2026-12-05', 'UTR1', 'M27'],
  'Myntra'
);
check('myntra NOD kept as non-order', !!nod && nod.data.isNonOrder === true, nod);
check('myntra NOD description', nod?.data.nonOrderDescription === 'M27');
const splitNod = paymentRow(
  myntraHeaders,
  ['', '', 'SplitNOD', '-250', '2026-12-05', 'UTR1', 'M27'],
  'Myntra'
);
check('myntra SplitNOD skipped', splitNod === null);

// --- Amazon flat file non-order aggregation ---
const flatHeaders = [
  'settlement-id', 'transaction-type', 'order-id', 'sku',
  'quantity-purchased', 'price-type', 'price-amount',
  'item-related-fee-type', 'item-related-fee-amount', 'total-amount',
  'posted-date', 'amount-type', 'amount-description',
];
const flatRow = (values: string[], rowNumber: number) => {
  const parsed: Record<string, any> = {};
  flatHeaders.forEach((h, i) => (parsed[h] = values[i]));
  return { rowNumber, values, parsed };
};
const flat = aggregateAmazonSettlementRows({
  headers: flatHeaders,
  rows: [
    flatRow(['SET1', 'Order', 'ORD1', 'SKU-A', '1', 'Principal', '500', 'Commission', '-50', '450', '2026-12-05', '', ''], 2),
    flatRow(['SET1', 'Service Fee', '', '', '', '', '', '', '', '-499', '2026-12-05', 'Subscription', 'Monthly fee'], 3),
    flatRow(['SET1', 'Transfer', '', '', '', '', '', '', '', '10000', '2026-12-06', '', ''], 4),
  ],
});
check('flat file order + non-order only', flat.length === 2, flat.map((r) => r.data.subOrderNo));
check(
  'flat file non-order amount',
  flat.find((r) => r.data.isNonOrder)?.data.finalSettlementAmount === -499
);

// --- Return filing month basis ---
check('months touched same month', monthsTouched('2026-12-01', '2026-12-31') === 1);
check('months touched 6-month span', monthsTouched('2026-08-15', '2027-01-02') === 6);
check('months touched year span', monthsTouched('2026-01-01', '2026-12-31') === 12);
// QA-05: filing months prorated by calendar month, filter-type independent.
check('filing full month = 1', filingMonthsForRange('2026-12-01', '2026-12-31') === 1);
check('filing full 6 months = 6', filingMonthsForRange('2026-08-01', '2027-01-31') === 6);
check('filing 7d cross-month prorated', filingMonthsForRange('2026-12-29', '2027-01-04') === Math.round((3/31 + 4/31) * 10000) / 10000);
check('filing monthly slices sum to span',
  Math.abs(
    filingMonthsForRange('2026-11-15', '2026-11-30') +
    filingMonthsForRange('2026-12-01', '2026-12-31') +
    filingMonthsForRange('2027-01-01', '2027-01-10') -
    filingMonthsForRange('2026-11-15', '2027-01-10')
  ) < 0.001);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nAll allocation/supersede/non-order checks passed');
