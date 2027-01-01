import { NextRequest, NextResponse } from 'next/server';
import { getOrders, searchStoreOrders } from '@/lib/rehanza/client';
import {
  errorResponse,
  parseListQuery,
  requireSession,
  unauthorizedResponse,
} from '@/lib/rehanza/http';

export const revalidate = 0;

/** GET /api/website/orders?page=&per_page=&status=&search= — live rehanza.in orders.
 * With search, matching runs server-side across all store orders (every
 * upstream page), not just the current page. */
export async function GET(request: NextRequest) {
  if (!(await requireSession())) return unauthorizedResponse();
  try {
    const { page, perPage, status, search } = parseListQuery(request.url);
    const result = search
      ? await searchStoreOrders(search, { page, perPage, status: status || undefined })
      : await getOrders({ page, perPage, status: status || undefined });
    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
