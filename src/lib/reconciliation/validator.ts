/**
 * CSV Validation for Marketplace Reconciliation (Meesho, Flipkart, Amazon, Myntra)
 * Validates file format, headers, and data types
 */

import {
  findOrderColumns,
  findPaymentColumns,
  findAdsColumns,
  parseNumeric,
  parseDate
} from './csv-parser';
import type { ReconPlatform } from './platform';

export interface ValidationError {
  rowNumber?: number;
  field?: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationError[];
  warnings: ValidationError[];
  headerMapping: Record<string, number>;
}

/**
 * Validate CSV headers exist and can be mapped
 */
function validateHeadersExist(
  headers: string[],
  sourceType: 'order' | 'payment' | 'ads',
  columnMapping: Record<string, number>,
  platform: ReconPlatform = 'Meesho'
): ValidationError[] {
  const errors: ValidationError[] = [];

  // Meesho keeps its original strict requirements. Other platforms'
  // standard reports do not always carry quantity / transaction id,
  // so those default (quantity 1) or stay optional there.
  const requiredFields: Record<string, string[]> =
    platform === 'Meesho'
      ? {
          order: ['subOrderNo', 'sku', 'quantity', 'orderDate'],
          payment: ['subOrderNo', 'transactionId', 'finalSettlementAmount'],
          ads: ['campaignId', 'adCost', 'deductionDate'],
        }
      : {
          order: ['subOrderNo', 'sku', 'orderDate'],
          payment: ['subOrderNo', 'finalSettlementAmount'],
          ads: ['adCost', 'deductionDate'],
        };

  const required = requiredFields[sourceType] || [];

  for (const field of required) {
    if (!(field in columnMapping)) {
      errors.push({
        field,
        message: `Required header not found: ${field}`,
        severity: 'error'
      });
    }
  }

  return errors;
}

/**
 * Validate Order CSV
 */
export function validateOrderCSV(
  csvData: {
    headers: string[];
    rows: Array<{ rowNumber: number; values: string[]; parsed: Record<string, any> }>;
  },
  platform: ReconPlatform = 'Meesho'
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  const headerMapping = findOrderColumns(csvData.headers);

  // Check if critical headers exist
  const headerErrors = validateHeadersExist(csvData.headers, 'order', headerMapping, platform);
  errors.push(...headerErrors);

  if (errors.length > 0) {
    return { isValid: false, errors, warnings, headerMapping };
  }

  // Validate each row
  for (const row of csvData.rows) {
    // Validate quantity is required and numeric
    if (headerMapping['quantity'] !== undefined) {
      const qty = row.values[headerMapping['quantity']];
      if (!qty || qty.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'quantity',
          message: 'Quantity is required',
          severity: 'error'
        });
      } else if (parseNumeric(qty) === null) {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'quantity',
          message: `Invalid quantity: "${qty}" is not a number`,
          severity: 'error'
        });
      }
    }

    // Validate SKU is required
    if (headerMapping['sku'] !== undefined) {
      const sku = row.values[headerMapping['sku']];
      if (!sku || sku.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'sku',
          message: 'SKU is required',
          severity: 'error'
        });
      }
    }

    // Sub order no should exist
    if (headerMapping['subOrderNo'] !== undefined) {
      const subOrderNo = row.values[headerMapping['subOrderNo']];
      if (!subOrderNo || subOrderNo.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'subOrderNo',
          message: 'Sub Order No is required',
          severity: 'error'
        });
      }
    }

    // Validate date format (warning so valid unstandardized strings don't abort upload)
    if (headerMapping['orderDate'] !== undefined) {
      const date = row.values[headerMapping['orderDate']];
      if (date && parseDate(date) === null) {
        warnings.push({
          rowNumber: row.rowNumber,
          field: 'orderDate',
          message: `Invalid date format: "${date}"`,
          severity: 'warning'
        });
      }
    }

    // Validate prices if present
    if (headerMapping['supplierListedPrice'] !== undefined) {
      const price = row.values[headerMapping['supplierListedPrice']];
      if (price && price.trim() !== '' && parseNumeric(price) === null) {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'supplierListedPrice',
          message: `Invalid supplier listed price: "${price}" is not a number`,
          severity: 'error'
        });
      }
    }

    if (headerMapping['supplierDiscountedPrice'] !== undefined) {
      const price = row.values[headerMapping['supplierDiscountedPrice']];
      if (price && price.trim() !== '' && parseNumeric(price) === null) {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'supplierDiscountedPrice',
          message: `Invalid supplier discounted price: "${price}" is not a number`,
          severity: 'error'
        });
      }
    }
  }

  if (platform !== 'Meesho' && errors.length > 0) {
    warnings.push(...errors.map((e) => ({ ...e, severity: 'warning' as const })));
    return { isValid: true, errors: [], warnings, headerMapping };
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    headerMapping
  };
}

/**
 * Validate Payment CSV
 */
export function validatePaymentCSV(
  csvData: {
    headers: string[];
    rows: Array<{ rowNumber: number; values: string[]; parsed: Record<string, any> }>;
  },
  platform: ReconPlatform = 'Meesho'
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  const headerMapping = findPaymentColumns(csvData.headers);

  // Check if critical headers exist
  const headerErrors = validateHeadersExist(csvData.headers, 'payment', headerMapping, platform);
  errors.push(...headerErrors);

  if (errors.length > 0) {
    return { isValid: false, errors, warnings, headerMapping };
  }

  // Validate each row
  for (const row of csvData.rows) {
    // Validate numeric fields
    const numericFields = [
      'finalSettlementAmount',
      'quantity',
      'commissionPercentage',
      'tcs',
      'tds',
      'tdsRate',
      'warehousingFee',
      'shippingCharge',
      'returnShippingCharge'
    ];

    for (const field of numericFields) {
      if (headerMapping[field] !== undefined) {
        const value = row.values[headerMapping[field]];
        if (value && value.trim() !== '' && parseNumeric(value) === null) {
          errors.push({
            rowNumber: row.rowNumber,
            field,
            message: `Invalid numeric value: "${value}" is not a number`,
            severity: 'error'
          });
        }
      }
    }

    // Validate dates
    const dateFields = ['orderDate', 'dispatchDate', 'paymentDate', 'deductionDate'];
    for (const field of dateFields) {
      if (headerMapping[field] !== undefined) {
        const value = row.values[headerMapping[field]];
        if (value && value.trim() !== '' && parseDate(value) === null) {
          warnings.push({
            rowNumber: row.rowNumber,
            field,
            message: `Invalid date format: "${value}"`,
            severity: 'warning'
          });
        }
      }
    }

    // Sub order no should exist
    if (headerMapping['subOrderNo'] !== undefined) {
      const subOrderNo = row.values[headerMapping['subOrderNo']];
      if (!subOrderNo || subOrderNo.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'subOrderNo',
          message: 'Sub Order No is required',
          severity: 'error'
        });
      }
    }

    // Transaction ID should exist
    if (headerMapping['transactionId'] !== undefined) {
      const transactionId = row.values[headerMapping['transactionId']];
      if (!transactionId || transactionId.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'transactionId',
          message: 'Transaction ID is required',
          severity: 'error'
        });
      }
    }

    // Final settlement amount should exist and be numeric
    if (headerMapping['finalSettlementAmount'] !== undefined) {
      const settlement = row.values[headerMapping['finalSettlementAmount']];
      if (!settlement || settlement.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'finalSettlementAmount',
          message: 'Final Settlement Amount is required',
          severity: 'error'
        });
      } else if (parseNumeric(settlement) === null) {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'finalSettlementAmount',
          message: `Invalid final settlement amount: "${settlement}" is not a number`,
          severity: 'error'
        });
      }
    }
  }

  if (platform !== 'Meesho' && errors.length > 0) {
    warnings.push(...errors.map((e) => ({ ...e, severity: 'warning' as const })));
    return { isValid: true, errors: [], warnings, headerMapping };
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    headerMapping
  };
}

/**
 * Validate Ads CSV
 */
export function validateAdsCSV(
  csvData: {
    headers: string[];
    rows: Array<{ rowNumber: number; values: string[]; parsed: Record<string, any> }>;
  },
  platform: ReconPlatform = 'Meesho'
): ValidationResult {
  const errors: ValidationError[] = [];
  const warnings: ValidationError[] = [];
  const headerMapping = findAdsColumns(csvData.headers);

  // Check if critical headers exist
  const headerErrors = validateHeadersExist(csvData.headers, 'ads', headerMapping, platform);
  errors.push(...headerErrors);

  if (errors.length > 0) {
    return { isValid: false, errors, warnings, headerMapping };
  }

  // Validate each row
  for (const row of csvData.rows) {
    // Campaign ID should exist
    if (headerMapping['campaignId'] !== undefined) {
      const campaignId = row.values[headerMapping['campaignId']];
      if (!campaignId || campaignId.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'campaignId',
          message: 'Campaign ID is required',
          severity: 'error'
        });
      }
    }

    // Ad Cost should exist and be numeric
    if (headerMapping['adCost'] !== undefined) {
      const adCost = row.values[headerMapping['adCost']];
      if (!adCost || adCost.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'adCost',
          message: 'Ad Cost is required',
          severity: 'error'
        });
      }
    }

    // Validate numeric fields
    const numericFields = ['adCost', 'creditsWaivers', 'adCostInclCredits', 'gst', 'totalAdsCost'];

    for (const field of numericFields) {
      if (headerMapping[field] !== undefined) {
        const value = row.values[headerMapping[field]];
        if (value && value.trim() !== '' && parseNumeric(value) === null) {
          errors.push({
            rowNumber: row.rowNumber,
            field,
            message: `Invalid numeric value: "${value}" is not a number`,
            severity: 'error'
          });
        }
      }
    }

    // Validate date
    if (headerMapping['deductionDate'] !== undefined) {
      const date = row.values[headerMapping['deductionDate']];
      if (!date || date.trim() === '') {
        errors.push({
          rowNumber: row.rowNumber,
          field: 'deductionDate',
          message: 'Deduction Date is required',
          severity: 'error'
        });
      } else if (parseDate(date) === null) {
        warnings.push({
          rowNumber: row.rowNumber,
          field: 'deductionDate',
          message: `Invalid date format: "${date}"`,
          severity: 'warning'
        });
      }
    }
  }

  if (platform !== 'Meesho' && errors.length > 0) {
    warnings.push(...errors.map((e) => ({ ...e, severity: 'warning' as const })));
    return { isValid: true, errors: [], warnings, headerMapping };
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    headerMapping
  };
}
