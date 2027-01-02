import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { calculateReconciliationFinancials } from '@/lib/reconciliation/financial-calculator';
import {
  RECON_PLATFORMS,
  normalizeReconPlatform,
  type ReconPlatform,
} from '@/lib/reconciliation/platform';
import { autoConfigureKnownSkuCosts } from '@/lib/reconciliation/sku-master-service';
import { getCanonicalAccounts, expandToCanonicalIds } from '@/lib/account-canonical';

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

interface MonthPoint {
  month: string;
  label: string;
  orders: number;
  sales: number;
  settlement: number;
  ads: number;
  profit: number;
  returnOrders: number;
  rtoOrders: number;
  awaitingPayment: number;
}

function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** Run async tasks with a small concurrency cap so Neon is not flooded. */
async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, () => worker())
  );
  return results;
}

/**
 * GET /api/reconciliation/monthly-profit?platform=Meesho
 * GET /api/reconciliation/monthly-profit?platform=All&accounts=<id1>,<id2>
 *
 * Month-wise orders, settlement, ads and net profit for the last 6
 * months in ONE request. Numbers come from the same
 * calculateReconciliationFinancials used everywhere else — no new
 * formula. `platform=All` sums every platform, `accounts` sums every
 * listed account; the per account + platform breakdown is returned
 * too so the Profit & Loss section can filter without refetching.
 * Without `accounts`, the x-account-id header account is used, which
 * keeps the Monthly Profit / Loss chart behaviour unchanged.
 */
export async function GET(request: NextRequest) {
  try {
    let session = null;
    try {
      session = await getServerSession(authOptions);
    } catch {
      // Ignored if called outside NextAuth context
    }

    const { searchParams } = new URL(request.url);
    const accountIds = Array.from(
      new Set(
        (searchParams.get('accounts') || '')
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      )
    );
    if (accountIds.length === 0) {
      const single =
        request.headers.get('x-account-id') || (session?.user as any)?.accountId;
      if (single) accountIds.push(String(single));
    }

    if (accountIds.length === 0) {
      return NextResponse.json(
        { success: false, message: 'Account context missing. Please select an active account.' },
        { status: 400 }
      );
    }

    const platformParam = (searchParams.get('platform') || '').trim().toLowerCase();
    const allPlatforms = platformParam === 'all';
    const platforms: ReconPlatform[] = allPlatforms
      ? RECON_PLATFORMS
      : [normalizeReconPlatform(searchParams.get('platform'))];

    // Auto-configure once per account for all months (no-op once configured).
    await Promise.all(
      accountIds.map(async (accountId) => {
        try {
          await autoConfigureKnownSkuCosts(accountId);
        } catch (skuErr) {
          console.error('Auto-configuring known SKU costs failed:', skuErr);
        }
      })
    );

    // Canonical aliases: selecting a shop covers every account id in its
    // alias group, and the breakdown is merged back under the canonical
    // primary id so existing account filters keep matching.
    const canonicalAccounts = await getCanonicalAccounts().catch(() => []);
    const groups: Array<{ primaryId: string; aliasIds: string[] }> = [];
    for (const id of accountIds) {
      const group = canonicalAccounts.find((a) => a.aliasIds.includes(id));
      const primaryId = group ? group.id : id;
      if (!groups.some((g) => g.primaryId === primaryId)) {
        groups.push({ primaryId, aliasIds: group ? group.aliasIds : expandToCanonicalIds(canonicalAccounts, [id]) });
      }
    }

    const monthDefs = lastSixMonths();
    const combos = groups.flatMap((group) =>
      platforms.map((platform) => ({ group, platform }))
    );

    const breakdown = await mapWithConcurrency(combos, 4, async ({ group, platform }) => {
      const perAlias = await Promise.all(
        group.aliasIds.map(async (accountId) =>
          Promise.all(
            monthDefs.map(async ({ month, label }) => {
              const summary = await calculateReconciliationFinancials(accountId, { month }, platform);
              return {
                month,
                label,
                orders: summary.orders.totalOrders,
                sales: summary.totalSalesInvoice,
                settlement: summary.settlementAmount,
                ads: summary.costs.adsCost,
                profit: summary.finalPayoutNetProfit,
                returnOrders: summary.orders.returnOrders,
                rtoOrders: summary.orders.rtoOrders,
                awaitingPayment: summary.orders.awaitingPayment,
              } as MonthPoint;
            })
          )
        )
      );
      const months: MonthPoint[] = monthDefs.map(({ month, label }, i) => ({
        month,
        label,
        orders: perAlias.reduce((sum, a) => sum + a[i].orders, 0),
        sales: round2(perAlias.reduce((sum, a) => sum + a[i].sales, 0)),
        settlement: round2(perAlias.reduce((sum, a) => sum + a[i].settlement, 0)),
        ads: round2(perAlias.reduce((sum, a) => sum + a[i].ads, 0)),
        profit: round2(perAlias.reduce((sum, a) => sum + a[i].profit, 0)),
        returnOrders: perAlias.reduce((sum, a) => sum + a[i].returnOrders, 0),
        rtoOrders: perAlias.reduce((sum, a) => sum + a[i].rtoOrders, 0),
        awaitingPayment: perAlias.reduce((sum, a) => sum + a[i].awaitingPayment, 0),
      }));
      return { accountId: group.primaryId, aliasIds: group.aliasIds, platform, months };
    });

    const months: MonthPoint[] = monthDefs.map(({ month, label }, i) => ({
      month,
      label,
      orders: breakdown.reduce((sum, b) => sum + b.months[i].orders, 0),
      sales: round2(breakdown.reduce((sum, b) => sum + b.months[i].sales, 0)),
      settlement: round2(breakdown.reduce((sum, b) => sum + b.months[i].settlement, 0)),
      ads: round2(breakdown.reduce((sum, b) => sum + b.months[i].ads, 0)),
      profit: round2(breakdown.reduce((sum, b) => sum + b.months[i].profit, 0)),
      returnOrders: breakdown.reduce((sum, b) => sum + b.months[i].returnOrders, 0),
      rtoOrders: breakdown.reduce((sum, b) => sum + b.months[i].rtoOrders, 0),
      awaitingPayment: breakdown.reduce((sum, b) => sum + b.months[i].awaitingPayment, 0),
    }));

    return NextResponse.json(
      {
        success: true,
        platform: allPlatforms ? 'All' : platforms[0],
        months,
        breakdown,
      },
      { status: 200 }
    );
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
