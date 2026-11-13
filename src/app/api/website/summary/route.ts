import { NextResponse } from 'next/server';
import { getDashboardSummary } from '@/lib/rehanza/client';
import { errorResponse, requireSession, unauthorizedResponse } from '@/lib/rehanza/http';

export const revalidate = 0;

/** GET /api/website/summary — live rehanza.in totals for today. */
export async function GET() {
  if (!(await requireSession())) return unauthorizedResponse();
  try {
    const data = await getDashboardSummary();
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return errorResponse(error);
  }
}
