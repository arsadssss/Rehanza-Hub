import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { allowed, ensureAlerts } from '@/lib/order-alerts/server';
import { sql } from '@/lib/db';

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!allowed((session?.user as { id?: string })?.id)) return new Response(null, { status: 401 });
  const cursor = new URL(req.url).searchParams.get('after');
  if (cursor && !/^\d{1,18}$/.test(cursor)) return new Response(null, { status: 400 });
  await ensureAlerts();
  // On a fresh device, only show events from today. Never replay imported history.
  const rows = await sql`SELECT id, details FROM order_alerts
    WHERE id > ${cursor || '0'}::bigint AND created_at >=
    CASE WHEN ${!cursor} THEN date_trunc('day', now() AT TIME ZONE 'Asia/Kolkata') AT TIME ZONE 'Asia/Kolkata'
         ELSE now() - interval '7 days' END
    ORDER BY id ASC LIMIT 100`;
  return Response.json(rows, { headers: { 'Cache-Control': 'private, no-store' } });
}
