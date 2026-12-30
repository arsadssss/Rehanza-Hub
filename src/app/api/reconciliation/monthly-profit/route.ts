import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { calculateReconciliationFinancials } from '@/lib/reconciliation/financial-calculator';
import { normalizeReconPlatform } from '@/lib/reconciliation/platform';
import { autoConfigureKnownSkuCosts } from '@/lib/reconciliation/sku-master-service';

export const revalidate = 0;

/** Last 6 calendar months ending with the current month (IST). */
function lastSixMonths(): Array<{ month: string; label: string }> {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const out: Array<{ month: string; label: string }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - i, 1));
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth();
    out.push({
      month: `${y}-${String(m + 1).padStart(2, '0')}`,
      label: `${names[m]} ${y}`,
    });
  }
  return out;
}

/**
 * GET /api/reconciliation/monthly-profit?platform=Meesho
 *
 * Month-wise net profit for the last 6 months in ONE request, so the
 * Monthly Profit / Loss chart renders on every platform tab. The chart
 * previously fired 6 parallel /financials calls (each re-running SKU
 * auto-configure + 5 aggregate queries); on Meesho, the heaviest
 * platform, those were slow enough that the chart stayed on its
 * loading skeleton and looked missing.
 */
export async function GET(request: NextRequest) {
  try {
    let session = null;
    try {
      session = await getServerSession(authOptions);
    } catch {
      // Ignored if called outside NextAuth context
    }
    const accountId = request.headers.get('x-account-id') || (session?.user as any)?.accountId;

    if (!accountId) {
      return NextResponse.json(
        { success: false, message: 'Account context missing. Please select an active account.' },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const platform = normalizeReconPlatform(searchParams.get('platform'));

    // Auto-configure once for all 6 months (no-op once configured).
    try {
      await autoConfigureKnownSkuCosts(accountId);
    } catch (skuErr) {
      console.error('Auto-configuring known SKU costs failed:', skuErr);
    }

    const months = await Promise.all(
      lastSixMonths().map(async ({ month, label }) => {
        const summary = await calculateReconciliationFinancials(accountId, { month }, platform);
        return {
          month,
          label,
          profit: summary.finalPayoutNetProfit,
          orders: summary.orders.totalOrders,
          settlement: summary.settlementAmount,
        };
      })
    );

    return NextResponse.json({ success: true, platform, months }, { status: 200 });
  } catch (error: any) {
    console.error('Monthly Profit API Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to calculate monthly profit',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}
