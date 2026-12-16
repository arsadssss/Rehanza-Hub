import { NextRequest, NextResponse } from 'next/server';
import { importListings } from '@/lib/products/listings-service';

export const revalidate = 0;

/**
 * POST /api/products/listings/import
 * Bulk upsert listings fetched from seller panels.
 * Body: { "listings": [ { platform, account, productType, sku, title,
 *         variant, price, mrp, stock, status, listingUrl, imageUrl } ] }
 * Same shape as the seed file ~/workspace/crm-products-listings.json.
 * Upsert key: (account, platform, SKU). Only bottle/juicer/makhana rows
 * are accepted; invalid rows come back in `errors`, valid ones still save.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const items = Array.isArray(body) ? body : body?.listings;
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Body must be { listings: [...] } with at least one listing' },
        { status: 400 },
      );
    }
    if (items.length > 2000) {
      return NextResponse.json(
        { success: false, message: 'Max 2000 listings per import' },
        { status: 400 },
      );
    }
    const result = await importListings(items);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('API Listings Import Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Import failed' },
      { status: 500 },
    );
  }
}
