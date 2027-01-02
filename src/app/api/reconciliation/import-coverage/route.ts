import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { getCanonicalAccounts } from '@/lib/account-canonical';
import { RECON_PLATFORMS } from '@/lib/reconciliation/platform';

export const revalidate = 0;

/**
 * GET /api/reconciliation/import-coverage
 *
 * 6-month import coverage grid: for every canonical account (Shop /
 * Lifestyle, all alias ids) x platform x month, whether Orders,
 * Payments and Ads data was imported for that month.
 *
 * Status is read from the actual imported rows, never guessed from
 * filenames or upload dates:
 * - Imported: dated rows exist for the month and their uploads had
 *   no failed rows.
 * - Partial: dated rows exist but a contributing upload had failed
 *   rows, or rows exist without a date so the month cannot be proven.
 * - Missing: no rows for the month.
 * A failed query returns an error, never a fake Missing grid.
 */

type SourceKey = 'orders' | 'payments' | 'ads';
type CoverageStatus = 'Imported' | 'Partial' | 'Missing';

const SOURCES: Array<{ key: SourceKey; table: string; dateExpr: string }> = [
  { key: 'orders', table: 'reconciliation_orders_raw', dateExpr: 'r.order_date::date' },
  { key: 'payments', table: 'reconciliation_payments_raw', dateExpr: 'r.payment_date::date' },
  { key: 'ads', table: 'reconciliation_rm_ads_raw', dateExpr: 'COALESCE(r.deduction_date, r.ad_date)::date' },
];

function lastSixMonths(): Array<{ month: string; label: string }> {
  const ist = new Date(Date.now() + 5.5 * 60 * 60 * 1000);
  const names = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const out: Array<{ month: string; label: string }> = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - i, 1));
    out.push({
      month: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`,
      label: `${names[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
    });
  }
  return out;
}

interface CoverageCell {
  status: CoverageStatus;
  rows: number;
}

export async function GET() {
  try {
    const accounts = (await getCanonicalAccounts()).filter((a) => !a.unmapped);
    const months = lastSixMonths();
    const firstMonth = `${months[0].month}-01`;

    // One query per source across every account/platform/month.
    const perSource = await Promise.all(
      SOURCES.map(async (source) => {
        const rows = await sql(
          `SELECT u.account_id::text AS account_id,
                  u.platform AS platform,
                  TO_CHAR(${source.dateExpr}, 'YYYY-MM') AS month,
                  COUNT(*)::int AS row_count,
                  COALESCE(SUM(u.failed_rows), 0)::int AS failed_rows
           FROM ${source.table} r
           JOIN reconciliation_uploads u ON u.id = r.upload_id
           WHERE ${source.dateExpr} >= $1::date
           GROUP BY u.account_id, u.platform, TO_CHAR(${source.dateExpr}, 'YYYY-MM')`,
          [firstMonth],
        );
        const undated = await sql(
          `SELECT u.account_id::text AS account_id, u.platform AS platform, COUNT(*)::int AS row_count
           FROM ${source.table} r
           JOIN reconciliation_uploads u ON u.id = r.upload_id
           WHERE ${source.dateExpr} IS NULL
           GROUP BY u.account_id, u.platform`,
          [],
        );
        return { key: source.key, rows, undated };
      }),
    );

    const grid = accounts.map((account) => ({
      accountId: account.id,
      label: account.label,
      canonical: account.canonical,
      aliasIds: account.aliasIds,
      platforms: RECON_PLATFORMS.map((platform) => ({
        platform,
        months: months.map(({ month, label }) => {
          const cell = {} as Record<SourceKey, CoverageCell>;
          for (const source of perSource) {
            const matched = source.rows.filter(
              (r: any) =>
                account.aliasIds.includes(String(r.account_id)) &&
                String(r.platform).toLowerCase() === platform.toLowerCase() &&
                r.month === month,
            );
            const rowCount = matched.reduce((sum: number, r: any) => sum + Number(r.row_count || 0), 0);
            const failed = matched.reduce((sum: number, r: any) => sum + Number(r.failed_rows || 0), 0);
            const undatedCount = source.undated
              .filter(
                (r: any) =>
                  account.aliasIds.includes(String(r.account_id)) &&
                  String(r.platform).toLowerCase() === platform.toLowerCase(),
              )
              .reduce((sum: number, r: any) => sum + Number(r.row_count || 0), 0);
            cell[source.key] = {
              rows: rowCount,
              status:
                rowCount > 0
                  ? failed > 0
                    ? 'Partial'
                    : 'Imported'
                  : undatedCount > 0
                    ? 'Partial'
                    : 'Missing',
            };
          }
          return { month, label, ...cell };
        }),
      })),
    }));

    return NextResponse.json({ success: true, months, grid }, { status: 200 });
  } catch (error: any) {
    console.error('Import coverage API error:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Import coverage unavailable',
        error: process.env.NODE_ENV === 'development' ? error.message : undefined,
      },
      { status: 500 },
    );
  }
}
