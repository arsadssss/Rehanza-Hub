import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';
import { getDashboardData, getPaymentsSummary } from '@/lib/dashboard-data';
import { calculateReconciliationFinancials } from '@/lib/reconciliation/financial-calculator';
import { calculateDailyFinancialTrends, calculateDailyFinancialTrendsByPlatform } from '@/lib/reconciliation/sku-analytics-calculator';
import { RECON_PLATFORMS } from '@/lib/reconciliation/platform';
import { autoConfigureKnownSkuCosts } from '@/lib/reconciliation/sku-master-service';
import { ReconciliationDateFilter } from '@/lib/reconciliation/types';

export const revalidate = 0;

// Neon par ek saath ~40 query fire hone se combos reject ho jate the
// (Dashboard "Partial data", Net Profit adhura). Limit 2 + ek retry.
async function runLimited<T>(tasks: Array<() => Promise<T>>): Promise<PromiseSettledResult<T>[]> {
  const results: PromiseSettledResult<T>[] = new Array(tasks.length);
  let next = 0;
  async function worker() {
    while (next < tasks.length) {
      const i = next++;
      try { results[i] = { status: 'fulfilled', value: await tasks[i]() }; }
      catch {
        try { results[i] = { status: 'fulfilled', value: await tasks[i]() }; }
        catch (reason) { results[i] = { status: 'rejected', reason }; }
      }
    }
  }
  await Promise.all([worker(), worker()]);
  return results;
}


/**
 * GET /api/dashboard/combined?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 *
 * Dashboard ka saara data EK request me (Sir, 30 Dec 2026 — dashboard
 * slow tha kyunki browser 18 alag request bhejta tha: 8 financials +
 * 8 daily-analytics + dashboard + payments, usse pehle accounts bhi).
 *
 * Numbers/formula bilkul wahi hain — server-side wahi functions chalte
 * hain jo pehle alag routes chalate the, bas parallel ek hi request me:
 *  - dashboard:      getDashboardData('all', startDate, endDate)
 *  - payments:       getPaymentsSummary('all', null, null)  (all-time)
 *  - financials:     dono account × chaaro platform, startDate–endDate
 *  - dailyAnalytics: dono account × chaaro platform, bina date filter
 *    (dashboard pehle bhi daily-analytics bina filter ke mangta tha)
 *
 * Ek hissa fail ho to baaki data phir bhi aata hai (pehle browser me
 * Promise.allSettled se yahi hota tha) — fail hisse ka summary null.
 */
export async function GET(request: NextRequest) {
  try {
    try {
      await getServerSession(authOptions);
    } catch {
      // Ignored if called outside NextAuth context (baaki routes jaisa hi)
    }

    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    if (startDate && isNaN(Date.parse(startDate))) {
      return NextResponse.json(
        { success: false, message: `Invalid startDate format: ${startDate}. Expected YYYY-MM-DD.` },
        { status: 400 }
      );
    }
    if (endDate && isNaN(Date.parse(endDate))) {
      return NextResponse.json(
        { success: false, message: `Invalid endDate format: ${endDate}. Expected YYYY-MM-DD.` },
        { status: 400 }
      );
    }
    if (startDate && endDate && new Date(startDate) > new Date(endDate)) {
      return NextResponse.json(
        { success: false, message: 'startDate cannot be after endDate.' },
        { status: 400 }
      );
    }

    const filter: ReconciliationDateFilter = {
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    };

    // Optional parts let the home page render operational KPIs without waiting
    // for the heavier reconciliation computations. The default response contract
    // stays exactly the same for any existing callers.
    const part = searchParams.get('part');
    if (part !== null && part !== 'core' && part !== 'reconciliation') {
      return NextResponse.json({ success: false, message: 'Invalid dashboard part' }, { status: 400 });
    }
    if (part === 'core') {
      const [dashboard, payments] = await Promise.all([
        getDashboardData('all', startDate, endDate, true).catch((err) => {
          console.error('Combined dashboard data failed:', err);
          return null;
        }),
        getPaymentsSummary('all', null, null).catch((err) => {
          console.error('Combined payments summary failed:', err);
          return null;
        }),
      ]);
      return NextResponse.json({ success: true, dashboard, payments });
    }

    // Accounts — wahi query jo /api/accounts chalata tha.
    let accounts: { id: string; label: string }[] = [];
    try {
      const rows = await sql`
        SELECT id, name
        FROM accounts
        WHERE LOWER(TRIM(name)) NOT LIKE '%cosmetic%'
        ORDER BY CASE WHEN LOWER(TRIM(name)) IN ('rehanza', 'rehanza shop') THEN 0 ELSE 1 END, name ASC
      `;
      const seen = new Set<string>();
      accounts = (rows || [])
        .filter((a: any) => a.id)
        .map((a: any) => ({
          id: String(a.id),
          label: String(a.name || '').toLowerCase().includes('lifestyle') ? 'Rehanza Lifestyle' : 'Rehanza Shop',
        }))
        .filter((a: any) => (seen.has(a.label) ? false : (seen.add(a.label), true)));
    } catch (err) {
      console.error('Combined dashboard accounts fetch failed:', err);
    }

    const dailyEnd = new Date(); const dailyStart = new Date(Date.now() - 89 * 86400000);
    const iso = (d: Date) => d.toISOString().slice(0, 10);
    const dailyFilter: ReconciliationDateFilter = { startDate: iso(dailyStart), endDate: iso(dailyEnd) };
    const combos = accounts.flatMap((account) =>
      RECON_PLATFORMS.map((platform) => ({ account, platform }))
    );

    // SKU cost auto-configure har account ke liye ek baar (pehle har
    // financials call par hota tha, single-flight se share ho jata tha).
    await Promise.all(
      accounts.map((account) =>
        autoConfigureKnownSkuCosts(account.id).catch((skuErr) => {
          console.error('Auto-configuring known SKU costs failed:', skuErr);
        })
      )
    );

    const getDailyResults = async () => {
      // Two account-scoped aggregate queries in the normal case instead of
      // eight per-platform calls. On any batch failure retry only that
      // account's original queries to preserve individual partial results.
      const grouped = await runLimited(accounts.map((account) => () =>
        calculateDailyFinancialTrendsByPlatform(account.id, dailyFilter)));
      const results: PromiseSettledResult<Awaited<ReturnType<typeof calculateDailyFinancialTrends>>>[] = [];
      for (let i = 0; i < accounts.length; i++) {
        const result = grouped[i];
        if (result.status === 'fulfilled') {
          for (const platform of RECON_PLATFORMS) {
            results.push({ status: 'fulfilled', value: result.value[platform] });
          }
        } else {
          results.push(...await runLimited(RECON_PLATFORMS.map((platform) => () =>
            calculateDailyFinancialTrends(accounts[i].id, dailyFilter, platform))));
        }
      }
      return results;
    };

    const [dashboard, payments, finResults, dailyResults] = await Promise.all([
      part === 'reconciliation' ? Promise.resolve(null) : getDashboardData('all', startDate, endDate).catch((err) => {
        console.error('Combined dashboard data failed:', err);
        return null;
      }),
      part === 'reconciliation' ? Promise.resolve(null) : getPaymentsSummary('all', null, null).catch((err) => {
        console.error('Combined payments summary failed:', err);
        return null;
      }),
      runLimited(combos.map(({ account, platform }) => () =>
        calculateReconciliationFinancials(account.id, filter, platform))),
      getDailyResults(),
    ]);

    const financials = combos.map(({ account, platform }, i) => {
      const r = finResults[i];
      const summary = r.status === 'fulfilled' ? r.value : null;
      if (r.status === 'rejected') {
        console.error(`Combined financials failed (${account.label} ${platform}):`, r.reason);
      }
      return {
        accountId: account.id,
        accountLabel: account.label,
        platform,
        summary,
        partial: r.status === 'rejected',
        period: summary?.period || null,
      };
    });

    const dailyAnalytics = combos.map(({ account, platform }, i) => {
      const r = dailyResults[i];
      if (r.status === 'rejected') {
        console.error(`Combined daily analytics failed (${account.label} ${platform}):`, r.reason);
      }
      return {
        accountId: account.id,
        accountLabel: account.label,
        platform,
        dailyTrends: r.status === 'fulfilled' ? r.value : [],
        partial: r.status === 'rejected',
      };
    });

    return NextResponse.json(
      {
        success: true,
        accounts,
        dashboard,
        payments,
        financials,
        dailyAnalytics,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('Combined Dashboard API Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to load combined dashboard data',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}
