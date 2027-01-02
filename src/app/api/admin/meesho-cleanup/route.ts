import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { requirePrivilegedUser } from '@/lib/auth-guard';

export const revalidate = 0;

/**
 * One-time cleanup (Sir order, 17 Dec 2026): purana Meesho connection data
 * delete. Sirf ye tables:
 *   meesho_orders, meesho_payments, meesho_sync_history,
 *   meesho_order_notifications, marketplace_connections (Meesho rows)
 * MAT chhuo: platform_payouts, product_skus, pricing, marketplace_orders,
 * reconciliation — is route me unka koi reference hi nahi hai.
 *
 * GET  /api/admin/meesho-cleanup           -> sirf counts (kuch delete nahi)
 * POST /api/admin/meesho-cleanup { confirm: "DELETE_OLD_MEESHO_DATA" }
 *      -> delete + baad ke counts verify karke return
 */

const TABLES = [
  'meesho_orders',
  'meesho_payments',
  'meesho_sync_history',
  'meesho_order_notifications',
  'marketplace_connections',
] as const;

// QA-04: one-time cleanup route — Owner/Admin only (was: any signed-in
// user). Kept working for the owner; disable it once the old Meesho
// data is confirmed gone.
async function unauthorized() {
  const guard = await requirePrivilegedUser();
  return guard.response || null;
}

async function tableExists(table: string): Promise<boolean> {
  const rows = await sql(
    `SELECT 1 FROM information_schema.tables
     WHERE table_schema = 'public' AND table_name = $1 LIMIT 1`,
    [table],
  );
  return rows.length > 0;
}

/** marketplace_connections me platform/provider column hai to sirf Meesho rows. */
async function connectionsFilter(): Promise<string> {
  const cols = await sql(
    `SELECT column_name FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'marketplace_connections'
       AND column_name IN ('platform', 'provider', 'marketplace', 'channel', 'source')`,
    [],
  );
  if (!cols.length) return ''; // purani connection table sirf Meesho ke liye thi
  const col = cols[0].column_name;
  return ` WHERE LOWER(${col}::text) LIKE '%meesho%'`;
}

async function counts() {
  const result: Record<string, number | null> = {};
  for (const table of TABLES) {
    if (!(await tableExists(table))) {
      result[table] = null; // table hi nahi hai
      continue;
    }
    const where = table === 'marketplace_connections' ? await connectionsFilter() : '';
    const rows = await sql(`SELECT COUNT(*)::int AS c FROM ${table}${where}`, []);
    result[table] = Number(rows[0]?.c || 0);
  }
  return result;
}

export async function GET() {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    return NextResponse.json({ success: true, counts: await counts() });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: 'Count failed', error: error.message },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const body = await request.json().catch(() => ({}));
    if (body?.confirm !== 'DELETE_OLD_MEESHO_DATA') {
      return NextResponse.json(
        { success: false, message: 'Confirm string missing' },
        { status: 400 },
      );
    }
    const before = await counts();
    for (const table of TABLES) {
      if (before[table] === null) continue;
      const where = table === 'marketplace_connections' ? await connectionsFilter() : '';
      await sql(`DELETE FROM ${table}${where}`, []);
    }
    const after = await counts();
    return NextResponse.json({ success: true, before, after });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: 'Cleanup failed', error: error.message },
      { status: 500 },
    );
  }
}
