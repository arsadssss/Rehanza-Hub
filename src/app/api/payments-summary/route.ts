import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';

export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const { searchParams: sp0 } = new URL(request.url);
    const accountId = sp0.get("accountId") || request.headers.get("x-account-id");
    const allAccounts = accountId === "all";
    if (!accountId) {
      return NextResponse.json({ success: false, message: "Account not selected" }, { status: 400 });
    }

    // Optional date range (additive, backward compatible): when both
    // fromDate/toDate are valid YYYY-MM-DD, totals cover only that range.
    const { searchParams } = new URL(request.url);
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromRaw = searchParams.get('fromDate');
    const toRaw = searchParams.get('toDate');
    const fromDate = fromRaw && dateRe.test(fromRaw) ? fromRaw : null;
    const toDate = toRaw && dateRe.test(toRaw) ? toRaw : null;

    const [result, byPlatform] = await Promise.all([
      sql`
        SELECT COALESCE(SUM(amount), 0) as total_received
        FROM platform_payouts
        WHERE is_deleted = false AND (${allAccounts}::boolean OR account_id::text = ${accountId})
          AND (${fromDate}::date IS NULL OR payout_date >= ${fromDate}::date)
          AND (${toDate}::date IS NULL OR payout_date <= ${toDate}::date)
      `,
      sql`
        SELECT platform,
               COALESCE(SUM(amount), 0) as total,
               COUNT(*)::int as count
        FROM platform_payouts
        WHERE is_deleted = false AND (${allAccounts}::boolean OR account_id::text = ${accountId})
          AND (${fromDate}::date IS NULL OR payout_date >= ${fromDate}::date)
          AND (${toDate}::date IS NULL OR payout_date <= ${toDate}::date)
        GROUP BY platform
        ORDER BY total DESC
      `,
    ]);

    return NextResponse.json({
      success: true,
      total_received: Number(result[0]?.total_received || 0),
      by_platform: (byPlatform || []).map((row: any) => ({
        platform: row.platform,
        total: Number(row.total || 0),
        count: Number(row.count || 0),
      })),
    });
  } catch (error: any) {
    console.error("API Payments Summary Error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch payments summary", error: error.message },
      { status: 500 }
    );
  }
}
