import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { DateRangePreset, ReconciliationDateFilter } from '@/lib/reconciliation/types';
import { resolveBiScope, generateScopedDecisionRecommendations } from '@/lib/reconciliation/scoped-analytics';

export const revalidate = 0;

/**
 * GET /api/reconciliation/decision-engine
 * 
 * Server-side Business Intelligence & Scaling Decision Engine API (Phase 4).
 * Generates explainable, deterministic SKU scaling and operational recommendations.
 */
export async function GET(request: NextRequest) {
  try {
    let session = null;
    try {
      session = await getServerSession(authOptions);
    } catch {
      // Ignored if called outside NextAuth context
    }
    const headerAccountId = request.headers.get('x-account-id') || (session?.user as any)?.accountId;

    const { searchParams } = new URL(request.url);
    // Canonical scope (R-01): ?account=all|shopId&platform=all|name matches
    // the Reports scope; no account param keeps legacy header behaviour.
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

    const { result, completeness } = await generateScopedDecisionRecommendations(scope, filter);

    return NextResponse.json(
      {
        success: true,
        period: result.period,
        summary: result.summary,
        decisions: result.decisions,
        priorityActions: result.priorityActions,
        scope: scope.label,
        completeness,
      },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('Decision Engine API Error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Failed to generate decision engine recommendations',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 }
    );
  }
}

