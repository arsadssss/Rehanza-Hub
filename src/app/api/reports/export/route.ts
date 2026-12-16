import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';

export const revalidate = 0;

function csvEscape(v: any) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * GET /api/reports/export?type=payouts|expenses|products|sku|tasks
 *   &from=YYYY-MM-DD&to=YYYY-MM-DD&accountId=&platform=&productType=
 * CSV download. PDF client print-window se banta hai (same data JSON format=json).
 */
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type') || 'payouts';
    const format = searchParams.get('format') || 'csv';
    const from = searchParams.get('from') || null;
    const to = searchParams.get('to') || null;
    const accountId = searchParams.get('accountId') || null;
    const platform = searchParams.get('platform') || null;
    const productType = searchParams.get('productType') || null;

    let rows: any[] = [];
    if (type === 'payouts') {
      rows = await sql`
        SELECT pp.payout_date AS date, a.name AS account, pp.platform, pp.amount, pp.reference
        FROM platform_payouts pp JOIN accounts a ON pp.account_id = a.id
        WHERE pp.is_deleted = false
          AND (${from}::date IS NULL OR pp.payout_date >= ${from}::date)
          AND (${to}::date IS NULL OR pp.payout_date <= ${to}::date)
          AND (${accountId}::text IS NULL OR pp.account_id::text = ${accountId})
          AND (${platform}::text IS NULL OR pp.platform = ${platform})
        ORDER BY pp.payout_date ASC`;
    } else if (type === 'expenses') {
      rows = await sql`
        SELECT e.expense_date AS date, e.description, e.amount, u.name AS added_by
        FROM business_expenses e LEFT JOIN users u ON e.created_by = u.id
        WHERE e.is_deleted = false
          AND (${from}::date IS NULL OR e.expense_date >= ${from}::date)
          AND (${to}::date IS NULL OR e.expense_date <= ${to}::date)
        ORDER BY e.expense_date ASC`;
    } else if (type === 'products' || type === 'sku') {
      rows = await sql`
        SELECT a.name AS account, ps.platform, ps.sku, ps.product_type, ps.variant,
               ps.price, ps.mrp, ps.stock, ps.listing_status, ps.listing_url
        FROM product_skus ps LEFT JOIN accounts a ON ps.account_id::text = a.id::text
        WHERE (${accountId}::text IS NULL OR ps.account_id::text = ${accountId})
          AND (${platform}::text IS NULL OR ps.platform = ${platform})
          AND (${productType}::text IS NULL OR ps.product_type = ${productType})
        ORDER BY a.name, ps.platform, ps.sku`;
    } else if (type === 'tasks') {
      rows = await sql`
        SELECT t.task_date AS date, t.task_name AS title, t.status, u.name AS assignee
        FROM tasks t LEFT JOIN users u ON t.created_by = u.id
        WHERE t.is_deleted = false
          AND (${from}::date IS NULL OR t.task_date >= ${from}::date)
          AND (${to}::date IS NULL OR t.task_date <= ${to}::date)
        ORDER BY t.task_date ASC`;
    } else {
      return NextResponse.json({ success: false, message: 'Unknown report type' }, { status: 400 });
    }

    if (format === 'json') return NextResponse.json({ success: true, type, rows });

    const cols = rows.length ? Object.keys(rows[0]) : ['date'];
    const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => csvEscape(r[c])).join(','))].join('\n');
    return new NextResponse(csv, {
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="rehanza-${type}-report.csv"`,
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, message: 'Report failed', error: error.message }, { status: 500 });
  }
}
