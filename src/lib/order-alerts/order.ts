import { z } from 'zod';

export type OrderAlert = {
  platform: string;
  product: string;
  qty: number;
  amount: number;
  account?: string;
  orderDate?: string;
};

const wooOrder = z.object({
  id: z.number().int().positive(),
  status: z.string(),
  currency: z.literal('INR'),
  total: z.coerce.number().finite().nonnegative(),
  line_items: z
    .array(
      z.object({
        name: z.string().trim().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .min(1),
});

export function websiteAlert(body: unknown) {
  const parsed = wooOrder.safeParse(body);
  if (!parsed.success) return null;
  const { id, status, total, line_items: items } = parsed.data;
  if (!['pending', 'processing', 'on-hold', 'completed'].includes(status)) return null;
  return {
    key: 'woo:' + id,
    order: {
      platform: 'Rehanza.in',
      product: items[0].name + (items.length > 1 ? ' +' + (items.length - 1) : ''),
      qty: items.reduce((sum, item) => sum + item.quantity, 0),
      amount: total,
    },
  };
}

// Do not allow a subscription to direct server requests to arbitrary hosts.
export function trustedEndpoint(value: string) {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      !url.hash &&
      url.pathname.length > 1 &&
      ([
        'fcm.googleapis.com',
        'updates.push.services.mozilla.com',
        'web.push.apple.com',
        'push.services.mozilla.com',
      ].includes(url.hostname) ||
        url.hostname.endsWith('.push.apple.com') ||
        url.hostname.endsWith('.notify.windows.com'))
    );
  } catch {
    return false;
  }
}

export const subscription = z.object({
  endpoint: z.string().max(2048).refine(trustedEndpoint),
  keys: z.object({
    auth: z.string().regex(/^[\w-]{22}$/),
    p256dh: z.string().regex(/^[\w-]{87}$/),
  }),
});

export type Activity =
  | (OrderAlert & { kind: 'order' })
  | { kind: 'payout'; amount: number; platform: string; date: string; account?: string };
export type ActivityRow = { id: string; details: Activity };

export function amountLabel(amount: number) {
  return (
    '₹' +
    amount.toLocaleString('en-IN', {
      minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
      maximumFractionDigits: 2,
    })
  );
}
