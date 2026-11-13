import { NextRequest, NextResponse } from 'next/server';
import { getCustomers } from '@/lib/rehanza/client';
import {
  errorResponse,
  parseListQuery,
  requireSession,
  unauthorizedResponse,
} from '@/lib/rehanza/http';

export const revalidate = 0;

/** GET /api/website/customers?page=&per_page= — live rehanza.in customers. */
export async function GET(request: NextRequest) {
  if (!(await requireSession())) return unauthorizedResponse();
  try {
    const { page, perPage } = parseListQuery(request.url);
    const result = await getCustomers({ page, perPage });
    return NextResponse.json({
      success: true,
      data: result.data,
      pagination: result.pagination,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
