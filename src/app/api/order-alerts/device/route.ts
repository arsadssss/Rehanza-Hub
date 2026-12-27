import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';
import { subscription, trustedEndpoint } from '@/lib/order-alerts/order';
import { allowed, ensureAlerts, pushConfig, send } from '@/lib/order-alerts/server';

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  const user = (session?.user as { id?: string } | undefined)?.id;
  if (!user) return new Response(null, { status: 401 });
  if (
    req.headers.get('origin') !== new URL(process.env.NEXTAUTH_URL || req.url).origin ||
    !req.headers.get('content-type')?.startsWith('application/json')
  ) {
    return new Response(null, { status: 403 });
  }
  const input = await req.json().catch(() => null);
  const endpoint = input?.device?.endpoint;
  const invalid = () => new Response(null, { status: 400 });
  if (!allowed(user) && input?.action !== 'disable') return new Response(null, { status: 403 });
  await ensureAlerts();
  if (input?.action === 'status') {
    const active =
      !!endpoint &&
      typeof endpoint === 'string' &&
      (await sql`SELECT 1 FROM order_devices WHERE endpoint=${endpoint} AND user_id=${user}`).length > 0;
    return Response.json({ active, publicKey: pushConfig()?.publicKey });
  }
  if (typeof endpoint !== 'string' || !trustedEndpoint(endpoint)) return invalid();
  if (input.action === 'disable') {
    await sql`DELETE FROM order_devices WHERE endpoint=${endpoint} AND user_id=${user}`;
    return Response.json({ active: false });
  }
  if (!pushConfig()) return new Response(null, { status: 503 });
  if (input.action === 'enable') {
    const device = subscription.safeParse(input.device);
    if (!device.success) return invalid();
    await sql`INSERT INTO order_devices(endpoint, user_id, keys)
      VALUES (${endpoint}, ${user}, ${JSON.stringify(device.data.keys)}::jsonb)
      ON CONFLICT (endpoint) DO UPDATE SET user_id=excluded.user_id, keys=excluded.keys, updated_at=now()`;
    return Response.json({ active: true });
  }
  if (input.action === 'test') {
    const [device] = await sql`SELECT endpoint, keys FROM order_devices
      WHERE endpoint=${endpoint} AND user_id=${user}`;
    if (!device) return new Response(null, { status: 404 });
    const sent = await send(device, {
      title: 'Rehanza · Test notification',
      body: 'Order and payout alerts are on for this device.',
      tag: 'order-test',
    });
    return Response.json({ sent }, { status: sent ? 200 : 502 });
  }
  return invalid();
}
