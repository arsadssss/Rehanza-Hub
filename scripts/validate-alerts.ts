import assert from 'node:assert/strict';
import { amountLabel, trustedEndpoint, websiteAlert } from '../src/lib/order-alerts/order';

const testOrder = {
  id: 31,
  total: '449.50',
  status: 'processing',
  currency: 'INR',
  line_items: [
    { name: 'Juicer', quantity: 1 },
    { name: 'Bottle', quantity: 2 },
  ],
  billing: { email: 'never-send@example.test' },
};
assert.deepEqual(websiteAlert(testOrder), {
  key: 'woo:31',
  order: { platform: 'Rehanza.in', product: 'Juicer +1', qty: 3, amount: 449.5 },
});
for (const status of ['cancelled', 'failed', 'refunded', 'checkout-draft']) {
  assert.equal(websiteAlert({ ...testOrder, status }), null);
}
assert.equal(websiteAlert({ ...testOrder, line_items: [] }), null);
assert.equal(websiteAlert({ ...testOrder, currency: 'USD' }), null);
assert.equal(amountLabel(4580.5), '₹4,580.50');
assert.equal(amountLabel(100000), '₹1,00,000');
assert(trustedEndpoint('https://web.push.apple.com/demo'));
assert(trustedEndpoint('https://fcm.googleapis.com/fcm/send/demo'));
assert(!trustedEndpoint('https://example.test/demo'));
console.log('Alert validation passed.');
