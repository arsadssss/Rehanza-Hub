import { sql } from '@/lib/db';
import { requireSession, unauthorizedResponse } from '@/lib/rehanza/http';
import { recordActivity, notify } from '@/lib/order-alerts/server';
import { after, NextResponse } from 'next/server';

export const revalidate = 0;

let payoutCleanupDone = false;
async function cleanupKnownDuplicatePayout() {
  if (payoutCleanupDone) return;
  payoutCleanupDone = true;
  try {
    // Flipkart 30 Dec 2026 ₹1,331.41 Lifestyle payout tha; 1 Jan ko wahi
    // Shop account me dobara add ho gaya. Lifestyle wali row rakho, dusri hatao.
    const rows = await sql`
      SELECT pp.id, a.name AS account_name FROM platform_payouts pp
      LEFT JOIN accounts a ON a.id::text = pp.account_id::text
      WHERE pp.platform = 'Flipkart' AND pp.payout_date = '2026-12-30'
        AND pp.amount = 1331.41 AND pp.is_deleted = false
      ORDER BY pp.id ASC`;
    if (rows.length > 1) {
      const keep = rows.find((r: any) => String(r.account_name || '').toLowerCase().includes('lifestyle')) || rows[0];
      for (const r of rows) {
        if (r.id !== keep.id) await sql`UPDATE platform_payouts SET is_deleted = true WHERE id = ${r.id}`;
      }
    }
  } catch (e) { console.error('Payout duplicate cleanup failed', e); }
}


/**
 * GET /api/payments
 * Fetches filtered total received and paginated payouts for the active account.
 */
export async function GET(request: Request) {
  try {
    await cleanupKnownDuplicatePayout();
    const { searchParams } = new URL(request.url);
    const accountId = request.headers.get("x-account-id");

    if (!accountId) {
      return NextResponse.json({ success: false, message: "Account context missing" }, { status: 400 });
    }

    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get('pageSize') || '10', 10) || 10));
    const platform = searchParams.get('platform');
    const fromDate = searchParams.get('fromDate');
    const toDate = searchParams.get('toDate');
    const offset = Math.max(0, (page - 1) * pageSize);

    // 1. Build Filtered Conditions (Common for Sum and Count)
    let whereClauses = ['is_deleted = false', 'account_id = $1'];
    let params: any[] = [accountId];
    let paramIndex = 2;

    if (platform && platform !== 'all') {
      whereClauses.push(`platform = $${paramIndex++}`);
      params.push(platform);
    }

    if (fromDate) {
      whereClauses.push(`payout_date >= $${paramIndex++}`);
      params.push(fromDate);
    }

    if (toDate) {
      whereClauses.push(`payout_date <= $${paramIndex++}`);
      params.push(toDate);
    }

    const whereString = `WHERE ${whereClauses.join(' AND ')}`;

    // 2. Fetch Aggregated Metrics (Filtered Sum and Count)
    const [summaryRes, countRes] = await Promise.all([
      sql(`SELECT COALESCE(SUM(amount), 0)::numeric as total FROM platform_payouts ${whereString}`, params),
      sql(`SELECT COUNT(*) FROM platform_payouts ${whereString}`, params)
    ]);

    const totalPaymentReceived = Number(summaryRes[0]?.total || 0);
    const totalRows = Number(countRes[0]?.count || 0);

    // 3. Build version of where string with aliases for the list query
    let listWhereClauses = ['pp.is_deleted = false', 'pp.account_id = $1'];
    let listParams: any[] = [accountId];
    let lIdx = 2;

    if (platform && platform !== 'all') {
      listWhereClauses.push(`pp.platform = $${lIdx++}`);
      listParams.push(platform);
    }

    if (fromDate) {
      listWhereClauses.push(`pp.payout_date >= $${lIdx++}`);
      listParams.push(fromDate);
    }

    if (toDate) {
      listWhereClauses.push(`pp.payout_date <= $${lIdx++}`);
      listParams.push(toDate);
    }

    const listWhereString = `WHERE ${listWhereClauses.join(' AND ')}`;

    // 4. Fetch payout list with Account Name JOIN
    const dataQuery = `
      SELECT 
        pp.id,
        pp.payout_date,
        pp.platform,
        pp.reference,
        pp.amount,
        pp.gst_account,
        a.name as account_name
      FROM platform_payouts pp
      JOIN accounts a ON pp.account_id = a.id
      ${listWhereString}
      ORDER BY pp.payout_date DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `;
    const payouts = await sql(dataQuery, listParams);

    return NextResponse.json({
      success: true,
      totalPaymentReceived,
      payouts: (payouts || []).map((p: any) => ({
        ...p,
        amount: Number(p.amount || 0)
      })),
      total: totalRows,
      page,
      pageSize
    });

  } catch (error: any) {
    console.error("API Payments GET Error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch payments", error: error.message }, { status: 500 });
  }
}

/**
 * POST /api/payments
 * Creates a new payout record injected with account context.
 */
export async function POST(request: Request) {
  if (!await requireSession()) return unauthorizedResponse();
  try {
    const accountId = request.headers.get("x-account-id");
    const body = await request.json();
    const { gst_account, platform, amount, payout_date, reference } = body;

    if (!accountId) return NextResponse.json({ message: "Account not selected" }, { status: 400 });
    if (!platform || amount === undefined || amount === null || amount === '' || !Number.isFinite(Number(amount)) || Number(amount) === 0 || !payout_date) return NextResponse.json({ message: "Missing required fields" }, { status: 400 });

    // Duplicate check dono account me: reference ho to reference hi identity hai;
    // warna same platform + date + amount kisi bhi account me dobara add nahi hoga
    // (1 Jan 2027: Flipkart Lifestyle payout galti se Shop me duplicate add hua tha).
    const cleanReference = typeof reference === 'string' && reference.trim() ? reference.trim() : null;
    const dup = cleanReference
      ? await sql`
          SELECT id FROM platform_payouts
          WHERE platform = ${platform}
            AND LOWER(TRIM(reference)) = LOWER(${cleanReference}) AND is_deleted = false
          LIMIT 1`
      : await sql`
          SELECT id FROM platform_payouts
          WHERE platform = ${platform}
            AND payout_date = ${payout_date} AND amount = ${amount} AND is_deleted = false
          LIMIT 1`;
    if (dup.length) {
      return NextResponse.json({ success: false, duplicate: true, message: "This payment is already added (duplicate)" }, { status: 409 });
    }

    const result = await sql`
      INSERT INTO platform_payouts (gst_account, platform, amount, payout_date, reference, account_id)
      VALUES (${gst_account}, ${platform}, ${amount}, ${payout_date}, ${cleanReference}, ${accountId})
      RETURNING *;
    `;

    let alert = null;
    try {
      const payout = result[0];
      const [accountRow] = await sql`SELECT name FROM accounts WHERE id = ${accountId} LIMIT 1`;
      alert = await recordActivity('payout:' + payout.id, {
        kind:'payout', platform:String(payout.platform).slice(0,50),
        amount:Number(payout.amount), date:String(payout_date).slice(0,10),
        account: accountRow?.name ? String(accountRow.name) : undefined,
      });
      const event = alert;
      if (event) after(() => notify(event));
    } catch { console.error('Payout alert failed'); }
    return NextResponse.json({ success: true, data: result[0], alert }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ message: "Failed to create payout", error: error.message }, { status: 500 });
  }
}

/**
 * PUT /api/payments
 * Updates an existing payout record.
 */
export async function PUT(request: Request) {
  if (!await requireSession()) return unauthorizedResponse();
  try {
    const accountId = request.headers.get("x-account-id");
    const body = await request.json();
    const { id, gst_account, platform, amount, payout_date, reference } = body;

    if (!id || !accountId) return NextResponse.json({ message: "ID and Account required" }, { status: 400 });
    if (!platform || !Number.isFinite(Number(amount)) || Number(amount) === 0 || !payout_date) return NextResponse.json({ message: "Missing required fields" }, { status: 400 });
    const cleanReference = typeof reference === 'string' && reference.trim() ? reference.trim() : null;
    const dup = cleanReference
      ? await sql`SELECT id FROM platform_payouts WHERE platform = ${platform} AND LOWER(TRIM(reference)) = LOWER(${cleanReference}) AND is_deleted = false AND id <> ${id} LIMIT 1`
      : await sql`SELECT id FROM platform_payouts WHERE platform = ${platform} AND payout_date = ${payout_date} AND amount = ${amount} AND is_deleted = false AND id <> ${id} LIMIT 1`;
    if (dup.length) return NextResponse.json({ success: false, duplicate: true, message: "This payment is already added (duplicate)" }, { status: 409 });

    const result = await sql`
      UPDATE platform_payouts
      SET gst_account = ${gst_account}, platform = ${platform}, amount = ${amount}, payout_date = ${payout_date}, reference = ${cleanReference}
      WHERE id = ${id} AND account_id = ${accountId} AND is_deleted = false
      RETURNING *;
    `;

    if (result.length === 0) return NextResponse.json({ message: "Payout not found or access denied" }, { status: 404 });
    return NextResponse.json({ success: true, data: result[0] });
  } catch (error: any) {
    return NextResponse.json({ message: "Failed to update payout", error: error.message }, { status: 500 });
  }
}

/**
 * DELETE /api/payments
 * Soft-deletes a payout record.
 */
export async function DELETE(request: Request) {
  if (!await requireSession()) return unauthorizedResponse();
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const accountId = request.headers.get("x-account-id");

    if (!id || !accountId) return NextResponse.json({ message: "ID and Account required" }, { status: 400 });

    const result = await sql`
      UPDATE platform_payouts 
      SET is_deleted = true 
      WHERE id = ${id} AND account_id = ${accountId} 
      RETURNING id;
    `;

    if (result.length === 0) return NextResponse.json({ message: "Payout not found or access denied" }, { status: 404 });
    return NextResponse.json({ success: true, message: "Payout deleted" });
  } catch (error: any) {
    return NextResponse.json({ message: "Failed to delete payout", error: error.message }, { status: 500 });
  }
}
