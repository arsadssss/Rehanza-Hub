import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { DateRangePreset, ReconciliationDateFilter } from '@/lib/reconciliation/types';
import { resolveBiScope, calculateScopedSkuAnalytics } from '@/lib/reconciliation/scoped-analytics';

export const revalidate = 0;

/**
 * GET /api/reconciliation/sku-analytics
 * 
 * Server-side SKU profitability & analytics endpoint (Phase 3).
 * Authenticates request, enforces account isolation, applies date filters,
 * and returns calculated SKU metrics, dynamic rankings, and loss concentration.
 */
export async function GET(request: NextRequest) {
  try {
    // 1. Session authentication & account extraction
    let session = null;
    try {
      session = await getServerSession(authOptions);
    } catch {
      // Ignored if called outside NextAuth context
    }
    const headerAccountId = request.headers.get('x-account-id') || (session?.user as any)?.accountId;

    // 2. Parse query parameters + canonical scope (R-01): ?account=all|shopId
    // &platform=all|name matches the Reports scope; no account param keeps
    // legacy header-account behaviour.
    const { searchParams } = new URL(request.url);
    let scope;
    try {
      scope = await resolveBiScope(searchParams, headerAccountId);
    } catch (err: any) {
      return NextResponse.json({ success: false, message: err.message }, { status: 400 });
    }
    if (!scope) {
      return NextResponse.json(
        { success: false, message: 'Account context missing. Please select an active account.' },
        { status: 400 }
      );
    }

    const rangeParam = searchParams.get('range');
    if (rangeParam && !['all', '7d', '30d', '90d', 'month', 'custom'].includes(rangeParam)) {
      return NextResponse.json({ success: false, message: 'Invalid range' }, { status: 400 });
    }
    const range = rangeParam as DateRangePreset | null;
    const month = searchParams.get('month');
    const yearStr = searchParams.get('year');
    const startDate = searchParams.get('startDate');
    const endDate = searchParams.get('endDate');

    // 3. Validate date inputs if provided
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
      range: range || undefined,
      month: month || undefined,
      year: yearStr ? parseInt(yearStr, 10) : undefined,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
    };

    // 4. Calculate SKU Analytics over the resolved scope
    const { result, completeness } = await calculateScopedSkuAnalytics(scope, filter);

    return NextResponse.json(
      {
        success: true,
        period: result.period,
        skus: result.skus,
        rankings: result.rankings,
        lossConcentration: result.lossConcentration,
        dailyTrends: result.dailyTrends,
        topReturnsRto: result.topReturnsRto,
        topPerformingProducts: result.topPerformingProducts,
        scope: scope.label,
        completeness,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('SKU Analytics API Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to calculate SKU analytics',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}

