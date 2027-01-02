import { NextRequest, NextResponse } from 'next/server';
import {
  getOperationalOrdersAnalytics,
  type AnalyticsRange,
} from '@/lib/marketplace/orders-analytics';

export const dynamic = 'force-dynamic';

/**
 * GET /api/marketplace/orders-analytics?range=today|7d|month|all
 * Session-protected (middleware). Operational Returns & RTO analytics
 * for the dashboard — Sales Channels orders, both accounts, separate
 * from imported reconciliation figures.
 */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get('range');
  const range: AnalyticsRange =
    raw === 'today' || raw === 'month' || raw === 'all' ? raw : '7d';
  try {
    const analytics = await getOperationalOrdersAnalytics(range);
    return NextResponse.json(analytics, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Orders analytics: query failed', error);
    return NextResponse.json(
      { success: false, error: 'Order data unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
