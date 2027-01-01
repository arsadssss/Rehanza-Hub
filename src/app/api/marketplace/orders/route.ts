import { recordActivity, notify } from '@/lib/order-alerts/server';
import { after, NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import {
  getMarketplaceOrders,
  createMarketplaceOrder,
  updateMarketplaceOrder,
  deleteMarketplaceOrder,
  DuplicateOrderError,
} from '@/lib/marketplace/orders-service';
import { applyOrderStockChange } from '@/lib/inventory/inventory-service';

export const revalidate = 0;

/**
 * Manual marketplace orders (Sales Channels > Marketplace Orders).
 * GET    /api/marketplace/orders?platform=&account=&from=&to=
 * POST   /api/marketplace/orders  { platform, account, orderId, product, qty, amount, status, orderDate }
 * PUT    /api/marketplace/orders  { id, ...fields }
 * DELETE /api/marketplace/orders?id=...
 */

async function unauthorized() {
  const session = await getServerSession(authOptions);
  return (session?.user as { id?: string } | undefined)?.id
    ? null
    : NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
}

function errorResponse(error: any, fallback: string) {
  const status = error instanceof DuplicateOrderError ? 409 : 400;
  return NextResponse.json(
    { success: false, message: error.message || fallback },
    { status },
  );
}

export async function GET(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const sp = request.nextUrl.searchParams;
    const { orders, summary } = await getMarketplaceOrders({
      platform: sp.get('platform') || undefined,
      account: sp.get('account') || undefined,
      status: sp.get('status') || undefined,
      from: sp.get('from') || undefined,
      to: sp.get('to') || undefined,
    });
    return NextResponse.json({ success: true, orders, summary });
  } catch (error: any) {
    console.error('API Marketplace Orders GET Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Could not load orders' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const body = await request.json();
    const order = await createMarketplaceOrder(body);
    // Stock auto kam — Cancelled/RTO/Return order par nahi
    if (!['Cancelled', 'RTO', 'Return'].includes(order.status)) {
      await applyOrderStockChange({ accountName: order.account, product: order.product, qty: order.qty, orderKey: `${order.platform}:${order.orderId}` });
    }
    let alert = null;
    if (!['Cancelled', 'RTO', 'Return'].includes(order.status)) {
      try {
        alert = await recordActivity('market:' + order.id, {
          kind:'order', platform:order.platform, product:order.product.slice(0,120),
          qty:order.qty, amount:order.amount, account:order.account, orderDate:order.orderDate,
        });
        const event = alert;
        if (event) after(() => notify(event));
      } catch { console.error('Marketplace alert failed', order.id); }
    }
    return NextResponse.json({ success: true, data: order, alert }, { status: 201 });
  } catch (error: any) {
    return errorResponse(error, 'Could not add order');
  }
}

export async function PUT(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const body = await request.json();
    const id = Number(body.id);
    if (!id) throw new Error('Order id is required');
    const order = await updateMarketplaceOrder(id, body);
    await applyOrderStockChange({ accountName: order.account, product: order.product, qty: order.qty, orderKey: `${order.platform}:${order.orderId}`, restock: ['Cancelled', 'RTO', 'Return'].includes(order.status) });
    return NextResponse.json({ success: true, data: order });
  } catch (error: any) {
    return errorResponse(error, 'Could not update order');
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const id = Number(request.nextUrl.searchParams.get('id'));
    if (!id) throw new Error('Order id is required');
    const { orders } = await getMarketplaceOrders({});
    const existing = orders.find((o: any) => Number(o.id) === id);
    await deleteMarketplaceOrder(id);
    if (existing) await applyOrderStockChange({ accountName: existing.account, product: existing.product, qty: existing.qty, orderKey: `${existing.platform}:${existing.orderId}`, restock: true });
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return errorResponse(error, 'Could not delete order');
  }
}
