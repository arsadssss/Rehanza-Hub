import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';

export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const accountId = request.headers.get("x-account-id");
    if (!accountId) {
      return NextResponse.json({ success: false, message: "Account not selected" }, { status: 400 });
    }

    const [result, byPlatform] = await Promise.all([
      sql`
        SELECT COALESCE(SUM(amount), 0) as total_received
        FROM platform_payouts
        WHERE is_deleted = false AND account_id = ${accountId}
      `,
      sql`
        SELECT platform,
               COALESCE(SUM(amount), 0) as total,
               COUNT(*)::int as count
        FROM platform_payouts
        WHERE is_deleted = false AND account_id = ${accountId}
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
