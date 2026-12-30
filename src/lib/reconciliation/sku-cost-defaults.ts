/**
 * Known SKU product costs (owner-confirmed) used to auto-configure
 * the SKU Cost Master so profit is never computed with ₹0 cost.
 *
 * Unit costs: steel bottle ₹115, temperature bottle ₹115, shaker
 * ₹175, USB juicer ₹160, manual hand juicer ₹170, combo ₹275.
 * Packaging ₹20 on every SKU. Pack variants (P2/P3/P4/P6, -02)
 * multiply the unit cost by the pack quantity.
 *
 * Returns null for SKUs that cannot be identified from the SKU code;
 * those stay pending for manual configuration instead of guessing.
 */

export const DEFAULT_PACKAGING_COST = 20;

export function knownSkuCost(sku: string | null | undefined): number | null {
  const s = String(sku || '').trim().toUpperCase();
  if (!s) return null;
  const packMatch =
    s.match(/-P(\d+)(?:-|$)/) ||
    s.match(/^(?:SLBT01|SSB|TB)-0?(\d+)$/) ||
    s.match(/-P(\d+)$/);
  const pack = packMatch ? parseInt(packMatch[1], 10) : 1;
  // Combo: temperature bottle + USB juicer
  if (/TB-MJB|MJB-TB/.test(s)) return 275 * pack;
  // Electric protein shaker (colour variants, -02/-03 are Pack of 1)
  if (/SHAKER/.test(s)) return 175;
  // Manual hand juicer incl. mini hand juicer colour variants
  if (/^(HJB|MHJ)/.test(s)) return 170 * pack;
  // USB rechargeable juicer blender
  if (/MJB/.test(s)) return 160 * pack;
  // Temperature display bottle
  if (/^(TB|TEMP|T-BOTTLE|LED-BOTTLE|TEMB)/.test(s)) return 115 * pack;
  // Stainless steel bottle
  if (/^(SLBT|SSB)/.test(s)) return 115 * pack;
  return null;
}

export function knownSkuCostConfig(
  sku: string | null | undefined
): { costPrice: number; packagingCost: number } | null {
  const costPrice = knownSkuCost(sku);
  if (costPrice === null) return null;
  return { costPrice, packagingCost: DEFAULT_PACKAGING_COST };
}
