import { recordActivity, notify } from '@/lib/order-alerts/server';
import { after, NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import {
  getMarketplaceOrders,
  createMarketplaceOrder,
  updateMarketplaceOrder,
  deleteMarketplaceOrder,
  getMarketplaceOrderById,
  DuplicateOrderError,
} from '@/lib/marketplace/orders-service';
import {
  reconcileOrderStock,
  type OrderStockResult,
} from '@/lib/inventory/inventory-service';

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

/**
 * Reconcile inventory to the order's current state (QA-03). The order
 * row is already saved, so a stock failure must not fail the request
 * (a retry would duplicate the order) — it is surfaced in the
 * response as `stock` and logged, never swallowed silently. The
 * ledger makes the next update/delete retry the same delta safely.
 */
async function syncStock(
  order: { id: number; platform: string; orderId: string; account: string; product: string; qty: number; status: string },
  previous?: { platform: string; orderId: string; account: string } | null,
): Promise<OrderStockResult & { error?: string }> {
  try {
    return await reconcileOrderStock({
      orderKey: `marketplace-order:${order.id}`,
      legacyOrderKey: `${(previous || order).platform}:${(previous || order).orderId}`,
      accountName: order.account,
      seedAccountNames: previous
        ? [previous.account, order.account]
        : [order.account],
      product: order.product,
      qty: order.qty,
      status: order.status,
    });
  } catch (error: any) {
    console.error('Marketplace order stock sync failed', order.id, error);
    return {
      applied: false,
      warnings: ['stock-sync-failed'],
      deductedQty: 0,
      reservedQty: 0,
      mainSku: null,
      error: error?.message || 'Stock sync failed',
    };
  }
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
    // Stock reconcile — Cancelled/RTO/Return par desired deduction 0.
    const stock = await syncStock(order);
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
    return NextResponse.json({ success: true, data: order, alert, stock }, { status: 201 });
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
    // Previous values seed the legacy ledger lookup if platform,
    // orderId or account changed in this update.
    const previous = await getMarketplaceOrderById(id);
    const order = await updateMarketplaceOrder(id, body);
    const stock = await syncStock(order, previous);
    return NextResponse.json({ success: true, data: order, stock });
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
    const existing = await getMarketplaceOrderById(id);
    if (!existing) throw new Error('Order not found');
    // Restock the actually-deducted qty BEFORE deleting: if the stock
    // transaction fails, the order stays and the delete can be
    // retried. Unmatched/missing inventory only warns (nothing was
    // deducted, or the row is gone) and does not block the delete.
    const stock = await syncStock({ ...existing, status: 'Cancelled' }, existing);
    if (stock.warnings.includes('stock-sync-failed')) {
      return NextResponse.json(
        {
          success: false,
          message: 'Could not restock inventory; order was not deleted. Please retry.',
          stock,
        },
        { status: 500 },
      );
    }
    await deleteMarketplaceOrder(id);
    return NextResponse.json({ success: true, stock });
  } catch (error: any) {
    return errorResponse(error, 'Could not delete order');
  }
}
