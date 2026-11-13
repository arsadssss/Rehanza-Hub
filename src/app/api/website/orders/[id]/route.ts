import { NextRequest, NextResponse } from 'next/server';
import { getOrder } from '@/lib/rehanza/client';
import { errorResponse, requireSession, unauthorizedResponse } from '@/lib/rehanza/http';

export const revalidate = 0;

/** GET /api/website/orders/{id} — live rehanza.in order detail. */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!(await requireSession())) return unauthorizedResponse();
  try {
    const { id } = await params;
    const orderId = Number.parseInt(id, 10);
    if (!Number.isFinite(orderId) || orderId <= 0) {
      return NextResponse.json(
        { success: false, message: 'Invalid order id.' },
        { status: 400 }
      );
    }
    const data = await getOrder(orderId);
    return NextResponse.json({ success: true, data });
  } catch (error) {
    return errorResponse(error);
  }
}
