import { NextRequest, NextResponse } from 'next/server';
import { requirePrivilegedUser } from '@/lib/auth-guard';
import { ReconciliationResetService } from '@/lib/reconciliation/reset-service';
import { normalizeReconPlatform } from '@/lib/reconciliation/platform';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

/**
 * GET /api/reconciliation/reset
 * Preview counts of reconciliation records to be cleared for the active account.
 */
/**
 * QA-04: Owner/Admin only. The account id still comes from the
 * x-account-id header (active-account UI), but only a privileged
 * user may preview or run a reset, and the id must be a real
 * account (checked in the reset service / counts query scope).
 */
async function guardAndAccount(
  request: NextRequest,
): Promise<{ accountId: string; response?: undefined } | { accountId?: undefined; response: NextResponse }> {
  const guard = await requirePrivilegedUser();
  if (guard.response) return { response: guard.response };
  const accountId = request.headers.get('x-account-id')?.trim();
  if (!accountId || accountId.length > 100) {
    return {
      response: NextResponse.json(
        { success: false, message: 'Account context missing. Please select an active account.' },
        { status: 400 }
      ),
    };
  }
  return { accountId };
}

function platformOr400(
  request: NextRequest,
): { platform: ReturnType<typeof normalizeReconPlatform>; response?: undefined } | { platform?: undefined; response: NextResponse } {
  try {
    return { platform: normalizeReconPlatform(request.nextUrl.searchParams.get('platform')) };
  } catch (error: any) {
    return {
      response: NextResponse.json(
        { success: false, message: error.message || 'Unsupported platform' },
        { status: 400 }
      ),
    };
  }
}

export async function GET(request: NextRequest) {
  try {
    const { accountId, response } = await guardAndAccount(request);
    if (response) return response;
    const parsed = platformOr400(request);
    if (parsed.response) return parsed.response;
    const platform = parsed.platform;
    const counts = await ReconciliationResetService.getDataCounts(accountId, platform);

    return NextResponse.json({
      success: true,
      accountId,
      counts,
    });
  } catch (error: any) {
    console.error('[API /api/reconciliation/reset GET] Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/reconciliation/reset
 * Safely clears imported reconciliation reports and transactions
 * for the active account while strictly preserving SKU Cost Master.
 */
export async function POST(request: NextRequest) {
  try {
    const { accountId, response } = await guardAndAccount(request);
    if (response) return response;
    const parsed = platformOr400(request);
    if (parsed.response) return parsed.response;
    const platform = parsed.platform;
    const result = await ReconciliationResetService.resetReconciliationData(accountId, platform);

    return NextResponse.json(result);
  } catch (error: any) {
    console.error('[API /api/reconciliation/reset POST] Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
