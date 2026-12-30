import { NextResponse } from 'next/server';
import { getDashboardData } from '@/lib/dashboard-data';

export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const accountId = request.headers.get("x-account-id");
    // Optional range (additive): fromDate/toDate YYYY-MM-DD scope the
    // payment/expense totals (dashboard home shows Last 7 Days).
    const { searchParams } = new URL(request.url);
    const dateRe = /^\d{4}-\d{2}-\d{2}$/;
    const fromRaw = searchParams.get('fromDate');
    const toRaw = searchParams.get('toDate');
    const fromDate = fromRaw && dateRe.test(fromRaw) ? fromRaw : null;
    const toDate = toRaw && dateRe.test(toRaw) ? toRaw : null;
    if (!accountId) {
      return NextResponse.json({ success: false, message: "Account not selected" }, { status: 400 });
    }

    const data = await getDashboardData(accountId, fromDate, toDate);
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("Dashboard API Error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch dashboard data", error: error.message }, { status: 500 });
  }
}
