/**
 * Row processing for reconciliation uploads (all platforms).
 * Extracted from the upload route so the monthly parity audit
 * (validate-monthly-parity.ts) runs the exact production logic.
 */

import { parseNumeric } from './csv-parser';
import type { ReconPlatform } from './platform';
import type { ProcessedRow } from './importer';

/**
 * Process a single row based on source type
 */
export function processRowData(
  row: { rowNumber: number; values: string[]; parsed: Record<string, any> },
  headerMapping: Record<string, number>,
  sourceType: string,
  platform: ReconPlatform = 'Meesho',
  headers: string[] = []
): {
  rowNumber: number;
  data: Record<string, any>;
  raw: Record<string, any>;
} | null {
  const raw = row.parsed;
  const data: Record<string, any> = {};

  if (sourceType === 'order') {
    data.subOrderNo = getString(row.values, headerMapping['subOrderNo']);
    data.catalogId = getString(row.values, headerMapping['catalogId']);
    data.orderDate = row.values[headerMapping['orderDate']] || null;
    data.orderSource = getString(row.values, headerMapping['orderSource']);
    data.customerState = getString(row.values, headerMapping['customerState']);
    data.productName = getString(row.values, headerMapping['productName']);
    data.sku = getString(row.values, headerMapping['sku']);
    data.size = getString(row.values, headerMapping['size']);
    data.quantity = parseNumeric(row.values[headerMapping['quantity']]);
    data.supplierListedPrice = parseNumeric(row.values[headerMapping['supplierListedPrice']]);
    data.supplierDiscountedPrice = parseNumeric(row.values[headerMapping['supplierDiscountedPrice']]);
    data.packetId = getString(row.values, headerMapping['packetId']);
    data.reasonForCredit = getString(row.values, headerMapping['reasonForCredit']);
  } else if (sourceType === 'payment') {
    data.subOrderNo = getString(row.values, headerMapping['subOrderNo']);
    data.orderNo = getString(row.values, headerMapping['orderNo']);
    data.transactionId = getString(row.values, headerMapping['transactionId']);
    data.orderDate = row.values[headerMapping['orderDate']] || null;
    data.dispatchDate = row.values[headerMapping['dispatchDate']] || null;
    data.paymentDate = row.values[headerMapping['paymentDate']] || null;
    data.productName = getString(row.values, headerMapping['productName']);
    data.supplierSku = getString(row.values, headerMapping['supplierSku']);
    data.catalogId = getString(row.values, headerMapping['catalogId']);
    data.orderSource = getString(row.values, headerMapping['orderSource']);
    data.liveOrderStatus = getString(row.values, headerMapping['liveOrderStatus']);
    data.productGst = parseNumeric(row.values[headerMapping['productGstPercent']]);
    data.listingPrice = parseNumeric(row.values[headerMapping['listingPrice']]);
    data.quantity = parseNumeric(row.values[headerMapping['quantity']]);
    data.finalSettlementAmount = parseNumeric(row.values[headerMapping['finalSettlementAmount']]);
    data.priceType = getString(row.values, headerMapping['priceType']);
    data.totalSaleAmount = parseNumeric(row.values[headerMapping['totalSaleAmount']]);
    data.totalSaleReturnAmount = parseNumeric(row.values[headerMapping['totalSaleReturnAmount']]);
    data.fixedFee = parseNumeric(row.values[headerMapping['fixedFee']]);
    data.fixedFeeGst = parseNumeric(row.values[headerMapping['fixedFeeGst']]);
    data.warehousingFee = parseNumeric(row.values[headerMapping['warehousingFee']]);
    data.warehousingFeeGst = parseNumeric(row.values[headerMapping['warehousingFeeGst']]);
    data.returnPremium = parseNumeric(row.values[headerMapping['returnPremium']]);
    data.returnPremiumOfReturn = parseNumeric(row.values[headerMapping['returnPremiumOfReturn']]);
    data.commissionPercentage = parseNumeric(row.values[headerMapping['commissionPercentage']]);
    data.commission = parseNumeric(row.values[headerMapping['commission']]);
    data.goldPlatformFee = parseNumeric(row.values[headerMapping['goldPlatformFee']]);
    data.mallPlatformFee = parseNumeric(row.values[headerMapping['mallPlatformFee']]);
    data.returnShippingCharge = parseNumeric(row.values[headerMapping['returnShippingCharge']]);
    data.gstCompensation = parseNumeric(row.values[headerMapping['gstCompensation']]);
    data.shippingCharge = parseNumeric(row.values[headerMapping['shippingCharge']]);
    data.otherSupportServiceCharges = parseNumeric(row.values[headerMapping['otherSupportServiceCharges']]);
    data.waivers = parseNumeric(row.values[headerMapping['waivers']]);
    data.netOtherSupportServiceCharges = parseNumeric(row.values[headerMapping['netOtherSupportServiceCharges']]);
    data.gstOnNetOtherSupportServiceCharges = parseNumeric(row.values[headerMapping['gstOnNetOtherSupportServiceCharges']]);
    data.tcs = parseNumeric(row.values[headerMapping['tcs']]);
    data.tdsRate = parseNumeric(row.values[headerMapping['tdsRate']]);
    data.tds = parseNumeric(row.values[headerMapping['tds']]);
    data.compensation = parseNumeric(row.values[headerMapping['compensation']]);
    data.claims = parseNumeric(row.values[headerMapping['claims']]);
    data.recovery = parseNumeric(row.values[headerMapping['recovery']]);
    data.claimsReason = getString(row.values, headerMapping['claimsReason']);
    data.compensationReason = getString(row.values, headerMapping['compensationReason']);
    data.recoveryReason = getString(row.values, headerMapping['recoveryReason']);
  } else if (sourceType === 'ads') {
    data.deductionDuration = getString(row.values, headerMapping['deductionDuration']);
    data.deductionDate = row.values[headerMapping['deductionDate']] || null;
    data.campaignId = getString(row.values, headerMapping['campaignId']);
    data.adCost = parseNumeric(row.values[headerMapping['adCost']]);
    data.creditsWaivers = parseNumeric(row.values[headerMapping['creditsWaivers']]);
    data.adCostInclCredits = parseNumeric(row.values[headerMapping['adCostInclCredits']]);
    data.gst = parseNumeric(row.values[headerMapping['gst']]);
    data.totalAdsCost = parseNumeric(row.values[headerMapping['totalAdsCost']]);
  }

  if (platform !== 'Meesho') {
    // Rows with no order reference: Amazon service-fee / Myntra NOD rows
    // are real non-order settlement (charges/credits with no order) and
    // belong in profit, so keep them under a NON-ORDER marker. Blank
    // rows, bank Transfer rows (the payout itself — counting them would
    // double-count settlement) and Myntra SplitNOD rows (money moved
    // between payments, not a new charge) are skipped.
    const subOrderUpper = String(data.subOrderNo || '').trim().toUpperCase();
    if (
      sourceType === 'order' &&
      (!data.subOrderNo || subOrderUpper === 'NOD')
    ) {
      return null;
    }
    if (sourceType === 'payment' && (!data.subOrderNo || subOrderUpper === 'NOD')) {
      const typeLabel = String(data.liveOrderStatus || '').trim();
      const typeUpper = typeLabel.toUpperCase();
      const amount = Number(data.finalSettlementAmount);
      const isSplitNod = /SPLIT\s*-?\s*NOD/.test(typeUpper) || subOrderUpper === 'SPLITNOD';
      const isTransfer = typeUpper.includes('TRANSFER');
      const isOrderLike = typeUpper === 'ORDER' || typeUpper === 'REFUND';
      if (
        isSplitNod ||
        isTransfer ||
        isOrderLike ||
        !Number.isFinite(amount) ||
        amount === 0
      ) {
        return null;
      }
      const label = subOrderUpper === 'NOD' ? 'NOD' : typeLabel || 'Non-Order';
      // Description/comment separates distinct charges of the same type
      // (Amazon description, Myntra NOD comment code) for dedupe/supersede.
      const descIdx = headers.findIndex((h) =>
        /^(description|comment|remarks?|reason)$/i.test(String(h || '').trim())
      );
      data.nonOrderDescription =
        descIdx >= 0 ? getString(row.values, descIdx) : null;
      data.isNonOrder = true;
      data.nonOrderType = label;
      data.subOrderNo = `NON-ORDER:${label}`;
      data.liveOrderStatus = label;
      raw['Non-Order Settlement'] = 'Yes';
      raw['Non-Order Type'] = label;
      if (data.nonOrderDescription) raw['Description'] = data.nonOrderDescription;
    }
    if (sourceType === 'order') {
      if (!data.sku) return null;
      if (!data.quantity || Number(data.quantity) <= 0) data.quantity = 1;
      // Flipkart "Selling Price Per Item" is per unit; revenue needs line total.
      const priceHeader = String(headers[headerMapping['supplierDiscountedPrice']] || '')
        .trim()
        .toLowerCase();
      if (
        priceHeader.includes('per item') &&
        data.supplierDiscountedPrice &&
        Number(data.quantity) > 1
      ) {
        data.supplierDiscountedPrice =
          Number(data.supplierDiscountedPrice) * Number(data.quantity);
      }
    }
    if (sourceType === 'payment') {
      // Amazon Date Range Transaction report: type Order = settled sale,
      // Refund = return. Other types without an order id are skipped above.
      const rawStatus = String(data.liveOrderStatus || '').trim().toUpperCase();
      if (rawStatus === 'ORDER') data.liveOrderStatus = 'Delivered';
      else if (rawStatus === 'REFUND') data.liveOrderStatus = 'Return';
      // Fee sign convention matches Meesho: deductions negative, claims positive.
      const feeFields = [
        'fixedFee', 'warehousingFee', 'commission', 'shippingCharge',
        'returnShippingCharge', 'tcs', 'tds', 'recovery',
        'otherSupportServiceCharges', 'netOtherSupportServiceCharges',
      ];
      // Return/refund rows carry fee reversals as positive amounts;
      // forcing them negative would double-count TCS/TDS addback.
      const isReturnRow =
        rawStatus === 'REFUND' ||
        rawStatus === 'REVERSE' ||
        rawStatus.includes('RETURN');
      // Non-order rows: settled amount is the cash truth; fee columns on
      // the same row are its breakdown, never deducted a second time.
      if (data.isNonOrder) {
        // TCS/TDS on a NOD/service row are deductions from its settled
        // amount; store with the same negative sign as order rows so the
        // profit add-back works uniformly.
        for (const f of ['tcs', 'tds']) {
          if (data[f] !== null && data[f] !== undefined && !isNaN(Number(data[f]))) {
            data[f] = -Math.abs(Number(data[f]));
          }
        }
      }
      if (!isReturnRow && !data.isNonOrder) {
        for (const f of feeFields) {
          if (data[f] !== null && data[f] !== undefined && !isNaN(Number(data[f]))) {
            data[f] = -Math.abs(Number(data[f]));
          }
        }
      }
      if (data.claims !== null && data.claims !== undefined && !isNaN(Number(data.claims))) {
        data.claims = Math.abs(Number(data.claims));
      }
      // Amazon splits TCS into TCS-CGST / TCS-SGST / TCS-IGST columns;
      // the single-column mapper only picks the first, understating the
      // TCS credit added back in profit. Sum every split column.
      const tcsSplitIdx = headers
        .map((h, i) => (/^tcs[- ]/i.test(String(h || '').trim()) ? i : -1))
        .filter((i) => i >= 0);
      if (tcsSplitIdx.length > 1) {
        const tcsTotal = tcsSplitIdx.reduce(
          (sum, i) => sum + (parseNumeric(row.values[i]) || 0),
          0
        );
        data.tcs = isReturnRow ? tcsTotal : -Math.abs(tcsTotal);
      }
      // Engine reads status/claims/recovery from raw_data (Meesho keys).
      if (data.liveOrderStatus) raw['Live Order Status'] = data.liveOrderStatus;
      if (data.supplierSku) raw['Supplier SKU'] = data.supplierSku;
      if (data.claims) raw['Claims'] = String(data.claims);
      if (data.recovery) raw['Recovery'] = String(data.recovery);
    }
    if (sourceType === 'ads') {
      if (!data.campaignId) data.campaignId = `${platform} Ads`;
      if (!data.totalAdsCost && data.adCost) data.totalAdsCost = Math.abs(Number(data.adCost));
      if (data.totalAdsCost) data.totalAdsCost = Math.abs(Number(data.totalAdsCost));
      if (data.adCost) data.adCost = Math.abs(Number(data.adCost));
    }
  }

  return { rowNumber: row.rowNumber, data, raw };
}

/**
 * Aggregate Amazon Settlement Report flat file (long format: one row per
 * price / fee component) into one payment row per order + SKU.
 * finalSettlementAmount = SUM(total-amount); sale = Principal price;
 * commission / fulfilment fees split by fee type.
 */
export function aggregateAmazonSettlementRows(csvData: {
  headers: string[];
  rows: Array<{ rowNumber: number; values: string[]; parsed: Record<string, any> }>;
}): ProcessedRow[] {
  const idx = (name: string) =>
    csvData.headers.findIndex((h) => h.trim().toLowerCase() === name);
  const col = {
    settlementId: idx('settlement-id'),
    transactionType: idx('transaction-type'),
    orderId: idx('order-id'),
    sku: idx('sku'),
    quantity: idx('quantity-purchased'),
    priceType: idx('price-type'),
    priceAmount: idx('price-amount'),
    feeType: idx('item-related-fee-type'),
    feeAmount: idx('item-related-fee-amount'),
    totalAmount: idx('total-amount'),
    postedDate: idx('posted-date'),
  };
  const get = (row: { values: string[] }, i: number) =>
    i >= 0 ? String(row.values[i] || '').trim() : '';
  const num = (row: { values: string[] }, i: number) =>
    i >= 0 ? parseNumeric(row.values[i]) || 0 : 0;

  const amountTypeIdx = idx('amount-type');
  const amountDescIdx = idx('amount-description');
  const groups = new Map<string, ProcessedRow & { _hasOrder: boolean; _hasRefund: boolean }>();
  for (const row of csvData.rows) {
    const orderId = get(row, col.orderId);
    const rowType = get(row, col.transactionType);
    if (!orderId) {
      // Non-order rows (Service Fee, subscription, storage...): keep the
      // net amount so profit includes them. Transfer rows are the bank
      // payout itself and are skipped to avoid double-counting.
      if (/transfer/i.test(rowType)) continue;
      const amount = num(row, col.totalAmount);
      if (!amount) continue;
      const description =
        get(row, amountDescIdx) || get(row, amountTypeIdx) || rowType || 'Non-Order';
      const label = rowType || 'Non-Order';
      const key = `NON-ORDER|${get(row, col.settlementId)}|${label.toLowerCase()}|${description.toLowerCase()}|${get(row, col.postedDate)}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          rowNumber: row.rowNumber,
          data: {
            subOrderNo: `NON-ORDER:${label}`,
            orderNo: null,
            transactionId: get(row, col.settlementId) || null,
            paymentDate: get(row, col.postedDate) || null,
            supplierSku: null,
            quantity: 0,
            finalSettlementAmount: 0,
            totalSaleAmount: 0,
            commission: 0,
            shippingCharge: 0,
            fixedFee: 0,
            liveOrderStatus: label,
            isNonOrder: true,
            nonOrderType: label,
            nonOrderDescription: description,
          },
          raw: {
            'Live Order Status': label,
            'Non-Order Settlement': 'Yes',
            'Non-Order Type': label,
            Description: description,
          },
          _hasOrder: false,
          _hasRefund: false,
        };
        groups.set(key, group);
      }
      group.data.finalSettlementAmount += amount;
      continue;
    }
    const sku = get(row, col.sku);
    const key = `${orderId}|${sku.toLowerCase()}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        rowNumber: row.rowNumber,
        data: {
          subOrderNo: orderId,
          orderNo: orderId,
          transactionId: get(row, col.settlementId) || null,
          paymentDate: get(row, col.postedDate) || null,
          supplierSku: sku || null,
          quantity: num(row, col.quantity) || 1,
          finalSettlementAmount: 0,
          totalSaleAmount: 0,
          commission: 0,
          shippingCharge: 0,
          fixedFee: 0,
          liveOrderStatus: 'Delivered',
        },
        raw: { 'Live Order Status': 'Delivered', ...(sku ? { 'Supplier SKU': sku } : {}) },
        _hasOrder: false,
        _hasRefund: false,
      };
      groups.set(key, group);
    }
    const type = get(row, col.transactionType).toLowerCase();
    if (type === 'order') group._hasOrder = true;
    if (type === 'refund') group._hasRefund = true;
    group.data.finalSettlementAmount += num(row, col.totalAmount);
    const priceType = get(row, col.priceType).toLowerCase();
    if (priceType === 'principal') {
      group.data.totalSaleAmount += num(row, col.priceAmount);
    }
    const feeType = get(row, col.feeType).toLowerCase();
    const feeAmount = num(row, col.feeAmount);
    if (feeType.includes('commission')) {
      group.data.commission += feeAmount;
    } else if (feeType.includes('fulfillment') || feeType.includes('fba')) {
      group.data.shippingCharge += feeAmount;
    } else if (feeType) {
      group.data.fixedFee += feeAmount;
    }
    const qty = num(row, col.quantity);
    if (qty > Number(group.data.quantity || 0)) group.data.quantity = qty;
  }

  return Array.from(groups.values()).map((group) => {
    if (group._hasRefund && !group._hasOrder) {
      group.data.liveOrderStatus = 'Return';
      group.raw['Live Order Status'] = 'Return';
    }
    const { _hasOrder, _hasRefund, ...rest } = group;
    return rest;
  });
}


/**
 * Get string value safely
 */
export function getString(values: string[], index: number | undefined): string | null {
  if (index === undefined) return null;
  const raw = values[index];
  if (raw === undefined || raw === null) return null;
  const value = String(raw).replace(/^["']|["']$/g, '').trim();
  return value && value !== '' ? value : null;
}
