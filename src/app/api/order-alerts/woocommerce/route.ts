import { createHmac, timingSafeEqual } from 'node:crypto';
import { websiteAlert } from '@/lib/order-alerts/order';
import { recordActivity, notify } from '@/lib/order-alerts/server';

export async function POST(req: Request) {
  const secret = process.env.WC_ORDER_WEBHOOK_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  // WooCommerce sends a form ping when the webhook is activated. Never ingest it.
  if (req.headers.get('content-type')?.startsWith('application/x-www-form-urlencoded')) {
    return new Response(null, { status: 200 });
  }
  const raw = Buffer.from(await req.arrayBuffer());
  const signature = Buffer.from(req.headers.get('x-wc-webhook-signature') || '', 'base64');
  const expected = createHmac('sha256', secret).update(raw).digest();
  if (signature.length !== expected.length || !timingSafeEqual(signature, expected)) {
    return new Response(null, { status: 401 });
  }
  if (req.headers.get('x-wc-webhook-topic') !== 'order.created') {
    return new Response(null, { status: 204 });
  }
  let body;
  try {
    body = JSON.parse(raw.toString('utf8'));
  } catch {
    return new Response(null, { status: 400 });
  }
  const alert = websiteAlert(body);
  if (alert) {
    const event = await recordActivity(alert.key, {
      kind: 'order',
      ...alert.order,
      product: alert.order.product.slice(0, 120),
    });
    if (event) await notify(event);
  }
  return new Response(null, { status: 204 });
}
