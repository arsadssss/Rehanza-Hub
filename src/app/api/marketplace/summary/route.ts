import { NextResponse } from 'next/server';
import { getOrdersSummary } from '@/lib/widgets/orders-summary';

export const dynamic = 'force-dynamic';

/**
 * GET /api/marketplace/summary — session-protected (middleware) twin of
 * /api/widgets/orders for the small cards at the top of the Sales
 * Channels page. Same getOrdersSummary, so page and widget numbers
 * always match. Both accounts combined.
 */
export async function GET() {
  try {
    const summary = await getOrdersSummary();
    return NextResponse.json(summary, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Marketplace summary: query failed', error);
    return NextResponse.json(
      { success: false, error: 'Order data unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
