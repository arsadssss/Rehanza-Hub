import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';
import { requirePrivilegedUser } from '@/lib/auth-guard';
import { getCanonicalAccounts } from '@/lib/account-canonical';

export const revalidate = 0;

/**
 * POST /api/payments/reset
 * Owner order (16 Dec 2026): purane sare payouts delete, sirf December se
 * continue. Body: { confirm: "DELETE_OLD_PAYOUTS", entries: [...] }
 * Har entry duplicate-check ke baad add hoti hai
 * (account + platform + date + amount same = skip).
 * accountKey: "shop" | "lifestyle" — canonical account se resolve hota hai.
 *
 * QA-04: Owner/Admin only. Every entry is validated BEFORE anything is
 * deleted, and delete + inserts run in ONE transaction — a bad entry
 * or a failed insert can no longer leave payouts wiped with nothing
 * re-added.
 */
export async function POST(request: Request) {
  const guard = await requirePrivilegedUser();
  if (guard.response) return guard.response;
  try {
    const body = await request.json().catch(() => null);
    if (body?.confirm !== 'DELETE_OLD_PAYOUTS') {
      return NextResponse.json({ success: false, message: 'Confirm string missing' }, { status: 400 });
    }
    if (!Array.isArray(body.entries) || body.entries.length > 1000) {
      return NextResponse.json(
        { success: false, message: 'entries must be an array of at most 1000 items' },
        { status: 400 },
      );
    }

    const accounts = await getCanonicalAccounts();
    const resolve = (key: string) =>
      accounts.find((a) => a.canonical === key) || null;

    // Validate everything up front; nothing is deleted on bad input.
    const errors: string[] = [];
    const prepared: Array<{
      accountId: string;
      accountName: string;
      platform: string;
      amount: number;
      date: string;
      reference: string | null;
    }> = [];
    const seen = new Set<string>();
    let skippedDuplicate = 0;

    body.entries.forEach((e: any, index: number) => {
      const label = `entries[${index}]`;
      if (!e || typeof e !== 'object') {
        errors.push(`${label}: not an object`);
        return;
      }
      if (e.accountKey !== 'shop' && e.accountKey !== 'lifestyle') {
        errors.push(`${label}: accountKey must be "shop" or "lifestyle"`);
        return;
      }
      const acc = resolve(e.accountKey);
      if (!acc) {
        errors.push(`${label}: account not found: ${e.accountKey}`);
        return;
      }
      const platform = String(e.platform || '').trim();
      if (!platform || platform.length > 50) {
        errors.push(`${label}: platform is required (max 50 chars)`);
        return;
      }
      const amount = Number(e.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000000) {
        errors.push(`${label}: amount must be between 0 and 100000000`);
        return;
      }
      const date = String(e.date || '');
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) {
        errors.push(`${label}: date must be YYYY-MM-DD`);
        return;
      }
      const reference =
        e.reference === undefined || e.reference === null
          ? null
          : String(e.reference).slice(0, 200);
      const dupKey = `${acc.id}|${platform.toLowerCase()}|${date}|${amount}`;
      if (seen.has(dupKey)) {
        skippedDuplicate++;
        return;
      }
      seen.add(dupKey);
      prepared.push({
        accountId: acc.id,
        accountName: acc.accountName,
        platform,
        amount,
        date,
        reference,
      });
    });

    if (errors.length) {
      return NextResponse.json(
        { success: false, message: 'Invalid entries; nothing was deleted', errors },
        { status: 400 },
      );
    }

    // Atomic: delete + all inserts in one Neon transaction. Duplicate
    // check is within the batch only, since the table is wiped first.
    const results = await sql.transaction([
      sql`DELETE FROM platform_payouts RETURNING id`,
      ...prepared.map(
        (e) => sql`
          INSERT INTO platform_payouts (gst_account, platform, amount, payout_date, reference, account_id)
          VALUES (${e.accountName}, ${e.platform}, ${e.amount}, ${e.date}, ${e.reference}, ${e.accountId})`,
      ),
    ]);
    const deleted = Array.isArray(results?.[0]) ? results[0].length : 0;

    const after = await sql`
      SELECT a.name AS account, pp.platform, COUNT(*)::int AS c, COALESCE(SUM(pp.amount),0)::numeric AS total
      FROM platform_payouts pp JOIN accounts a ON pp.account_id = a.id
      WHERE pp.is_deleted = false
      GROUP BY a.name, pp.platform ORDER BY a.name, pp.platform`;

    return NextResponse.json({
      success: true,
      deleted,
      added: prepared.length,
      skippedDuplicate,
      errors,
      summary: after,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: 'Reset failed', error: error.message }, { status: 500 });
  }
}
