import { NextRequest, NextResponse } from 'next/server';
import { getOrders } from '@/lib/rehanza/client';
import {
  errorResponse,
  parseListQuery,
  requireSession,
  unauthorizedResponse,
} from '@/lib/rehanza/http';

export const revalidate = 0;

/** GET /api/website/orders?page=&per_page=&status= — live rehanza.in orders. */
export async function GET(request: NextRequest) {
  if (!(await requireSession())) return unauthorizedResponse();
  try {
    const { page, perPage, status } = parseListQuery(request.url);
    const result = await getOrders({ page, perPage, status: status || undefined });
    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
