/**
 * Reconciliation Platforms
 *
 * Single source of truth for the marketplaces supported by the
 * Finance > Reconciliation section. Meesho was the original platform;
 * Flipkart, Amazon and Myntra follow the exact same data model
 * (Orders + Payments/Settlement + Ads CSV imports, shared SKU Cost
 * Master, same profit formula), scoped per platform + account.
 */

export type ReconPlatform = 'Meesho' | 'Flipkart' | 'Amazon' | 'Myntra';

export const RECON_PLATFORMS: ReconPlatform[] = [
  'Meesho',
  'Flipkart',
  'Amazon',
  'Myntra',
];

export const DEFAULT_RECON_PLATFORM: ReconPlatform = 'Meesho';

/**
 * Normalize any incoming platform value (query param, form field)
 * to a supported platform. Missing values default to Meesho; unknown
 * values throw instead of silently returning Meesho data.
 */
export function parseReconPlatform(value?: string | null): ReconPlatform | null {
  if (!value) return DEFAULT_RECON_PLATFORM;
  const clean = String(value).trim().toLowerCase();
  return RECON_PLATFORMS.find((p) => p.toLowerCase() === clean) || null;
}

export function normalizeReconPlatform(value?: string | null): ReconPlatform {
  const parsed = parseReconPlatform(value);
  if (!parsed) throw new Error(`Unsupported reconciliation platform: ${value}`);
  return parsed;
}

/** Ads file label per platform (Meesho calls it RM Ads). */
export function adsLabelForPlatform(platform: ReconPlatform): string {
  return platform === 'Meesho' ? 'RM Ads' : 'Ads';
}

/** Short hint describing which panel reports to upload per platform. */
export function importHintForPlatform(platform: ReconPlatform): string {
  switch (platform) {
    case 'Flipkart':
      return 'Upload Flipkart Orders report, Settlement report, or Ads CSV with auto-detection & deduplication';
    case 'Amazon':
      return 'Upload Amazon Orders report, Settlement / Transaction report, or Ads CSV with auto-detection & deduplication';
    case 'Myntra':
      return 'Upload Myntra Orders report, Payment / Settlement report, or Ads CSV with auto-detection & deduplication';
    default:
      return 'Upload Orders, Payments, or RM Ads CSV with auto-detection & deduplication';
  }
}
