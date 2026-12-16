import { NextRequest, NextResponse } from 'next/server';
import { getPurgeCounts, purgeOldProducts } from '@/lib/products/listings-service';

export const revalidate = 0;

/**
 * Old-products purge (owner order 16 Dec 2026: purane sare products delete).
 * GET  /api/products/listings/purge  -> counts preview, deletes NOTHING.
 * POST /api/products/listings/purge  { confirm: "DELETE_OLD_PRODUCTS",
 *                                      includeMainProducts?: boolean }
 * Deletes only OLD product_skus rows (no bottle/juicer/makhana type).
 * New listings always survive. allproducts table is never touched here.
 */
export async function GET() {
  try {
    const counts = await getPurgeCounts();
    return NextResponse.json({ success: true, counts });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to count products' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}));
    if (body?.confirm !== 'DELETE_OLD_PRODUCTS') {
      return NextResponse.json(
        { success: false, message: 'Confirmation required: { confirm: "DELETE_OLD_PRODUCTS" }' },
        { status: 400 },
      );
    }
    const result = await purgeOldProducts(body?.includeMainProducts === true);
    return NextResponse.json({ success: true, ...result });
  } catch (error: any) {
    console.error('API Listings Purge Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Purge failed' },
      { status: 500 },
    );
  }
}
