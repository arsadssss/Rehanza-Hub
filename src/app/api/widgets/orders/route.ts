import { NextResponse } from 'next/server';
import { authorizeWidgetRequest } from '@/lib/widgets/auth';
import { getOrdersSummary } from '@/lib/widgets/orders-summary';

export const dynamic = 'force-dynamic';

/**
 * GET /api/widgets/orders — read-only aggregate for the iPhone
 * Scriptable "Live Orders Dashboard" widget. The counting rules live
 * in getOrdersSummary (shared with the Sales Channels page cards).
 */
export async function GET(request: Request) {
  const auth = authorizeWidgetRequest(request);
  if (!auth.ok) return auth.response;

  try {
    const summary = await getOrdersSummary();
    return NextResponse.json(summary, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    console.error('Widget orders: marketplace query failed', error);
    return NextResponse.json(
      { success: false, error: 'Order data unavailable' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    );
  }
}
