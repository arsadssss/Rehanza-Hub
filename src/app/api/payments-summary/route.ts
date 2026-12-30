import { NextResponse } from 'next/server';
import { getPaymentsSummary } from '@/lib/dashboard-data';

export const revalidate = 0;

export async function GET(request: Request) {
  try {
    const { searchParams: sp0 } = new URL(request.url);
    const accountId = sp0.get("accountId") || request.headers.get("x-account-id");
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

    const data = await getPaymentsSummary(accountId, fromDate, toDate);
    return NextResponse.json(data);
  } catch (error: any) {
    console.error("API Payments Summary Error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to fetch payments summary", error: error.message },
      { status: 500 }
    );
  }
}
