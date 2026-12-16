import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';

export const revalidate = 0;

/**
 * POST /api/payments/reset
 * Owner order (16 Dec 2026): purane sare payouts delete, sirf December se
 * continue. Body: { confirm: "DELETE_OLD_PAYOUTS", entries: [...] }
 * Har entry duplicate-check ke baad add hoti hai
 * (account + platform + date + amount same = skip).
 * accountKey: "shop" | "lifestyle" — account naam se resolve hota hai.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    if (body?.confirm !== 'DELETE_OLD_PAYOUTS') {
      return NextResponse.json({ success: false, message: 'Confirm string missing' }, { status: 400 });
    }
    const entries: any[] = Array.isArray(body.entries) ? body.entries : [];

    const accounts = await sql`SELECT id, name FROM accounts`;
    const resolve = (key: string) => {
      if (key === 'lifestyle') return accounts.find((a: any) => /lifestyle|home|official/i.test(a.name));
      return accounts.find((a: any) => /^\s*rehanza\s*$/i.test(a.name) || /shop/i.test(a.name));
    };

    const before = await sql`SELECT COUNT(*)::int AS c FROM platform_payouts WHERE is_deleted = false`;
    await sql`DELETE FROM platform_payouts`;
    const deleted = Number(before[0]?.c || 0);

    let added = 0, skippedDuplicate = 0;
    const errors: string[] = [];
    for (const e of entries) {
      const acc = resolve(e.accountKey);
      if (!acc) { errors.push(`account nahi mila: ${e.accountKey}`); continue; }
      const dup = await sql`
        SELECT id FROM platform_payouts
        WHERE account_id = ${acc.id} AND platform = ${e.platform}
          AND payout_date = ${e.date} AND amount = ${e.amount}
        LIMIT 1`;
      if (dup.length) { skippedDuplicate++; continue; }
      await sql`
        INSERT INTO platform_payouts (gst_account, platform, amount, payout_date, reference, account_id)
        VALUES (${acc.name}, ${e.platform}, ${e.amount}, ${e.date}, ${e.reference || null}, ${acc.id})`;
      added++;
    }

    const after = await sql`
      SELECT a.name AS account, pp.platform, COUNT(*)::int AS c, COALESCE(SUM(pp.amount),0)::numeric AS total
      FROM platform_payouts pp JOIN accounts a ON pp.account_id = a.id
      WHERE pp.is_deleted = false
      GROUP BY a.name, pp.platform ORDER BY a.name, pp.platform`;

    return NextResponse.json({ success: true, deleted, added, skippedDuplicate, errors, summary: after });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: 'Reset failed', error: error.message }, { status: 500 });
  }
}
