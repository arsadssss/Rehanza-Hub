import { sql } from '@/lib/db';
import webpush from 'web-push';
import { amountLabel, trustedEndpoint, type Activity, type ActivityRow } from './order';

let ready: Promise<void> | undefined;
export function ensureAlerts() {
  return (ready ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS order_alerts (
      id BIGSERIAL PRIMARY KEY, event_key TEXT UNIQUE NOT NULL,
      details JSONB NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
    await sql`CREATE TABLE IF NOT EXISTS order_devices (
      endpoint TEXT PRIMARY KEY, user_id TEXT NOT NULL, keys JSONB NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`;
  })().catch((err) => {
    ready = undefined;
    throw err;
  }));
}

export function pushConfig() {
  const {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: subject,
  } = process.env;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

type Device = { endpoint: string; keys: { p256dh: string; auth: string } };

export async function send(device: Device, message: object) {
  const vapidDetails = pushConfig();
  if (!vapidDetails || !trustedEndpoint(device.endpoint)) return false;
  try {
    await webpush.sendNotification(device, JSON.stringify(message), {
      vapidDetails,
      TTL: 3600,
      urgency: 'high',
      timeout: 4500,
    });
    return true;
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) {
      await sql`DELETE FROM order_devices WHERE endpoint = ${device.endpoint}`;
    } else console.warn('Order push failed', status || 'network');
    return false;
  }
}

// These events span both CRM accounts, so only allow designated operators.
export function allowed(userId?: string) {
  return !!userId && !!process.env.CRM_ALERT_USER_IDS?.split(',').some((id) => id.trim() === userId);
}

export async function recordActivity(key: string, details: Activity): Promise<ActivityRow | null> {
  await ensureAlerts();
  const [event] = await sql`INSERT INTO order_alerts (event_key, details)
    VALUES (${key}, ${JSON.stringify(details)}::jsonb)
    ON CONFLICT (event_key) DO NOTHING RETURNING id`;
  return event ? { id: String(event.id), details } : null;
}

export async function notify(event: ActivityRow) {
  if (!pushConfig()) return;
  const { details, id } = event;
  const devices: (Device & { user_id: string })[] =
    await sql`SELECT d.endpoint, d.keys, d.user_id FROM order_devices d
    JOIN users u ON u.id::text = d.user_id`;
  const recipients = devices.filter((d) => allowed(d.user_id));
  if (!recipients.length) return;
  const amount = amountLabel(details.amount);
  let message;
  if (details.kind === 'payout') {
    message = {
      title: 'Rehanza · New payout added',
      body: [details.account, details.platform].filter(Boolean).join(' · ') + ' · ' + amount,
      tag: 'payout-' + id,
    };
  } else {
    const [today] = await sql`SELECT count(*)::int AS count FROM order_alerts
      WHERE details->>'kind'='order' AND created_at >=
        date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'`;
    const istToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    const isTodayOrder = !details.orderDate || details.orderDate.slice(0, 10) === istToday;
    message = {
      title: isTodayOrder ? 'Rehanza · New order received!' : 'Rehanza · Order added',
      body:
        [details.account, details.platform].filter(Boolean).join(' · ') +
        ' · ' +
        details.product +
        ' × ' +
        details.qty +
        '\n' +
        amount +
        (isTodayOrder ? ' · New orders today: ' + today.count : ' · Order date: ' + details.orderDate),
      tag: 'order-' + id,
    };
  }
  await Promise.allSettled(recipients.map((device) => send(device, message)));
}
