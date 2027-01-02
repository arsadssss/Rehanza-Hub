"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight, BarChart3 } from "lucide-react";
import { apiFetch } from "@/lib/apiFetch";
import { formatINR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { FilterSelect } from "@/components/ui/filter-select";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardNumber } from "./dashboard-motion";

/**
 * Dashboard Reconciliation Analytics (owner order 2 Jan 2027), at the
 * very bottom of the dashboard. Every number comes from the same
 * Finance > Reconciliation source (/api/reconciliation/monthly-profit
 * -> calculateReconciliationFinancials, canonical alias ids included)
 * — no new formula, no fake zero: a failed load shows Unavailable.
 * The import coverage grid reads actual imported rows per
 * account/platform/month/source.
 */

interface MonthPoint {
  month: string;
  label: string;
  orders: number;
  sales: number;
  settlement: number;
  ads: number;
  profit: number;
  returnOrders: number;
  rtoOrders: number;
  awaitingPayment: number;
}

interface BreakdownEntry {
  accountId: string;
  platform: string;
  months: MonthPoint[];
}

interface AccountOption {
  id: string;
  label: string;
  canonical: string;
}

type CoverageStatus = "Imported" | "Partial" | "Missing";
interface CoverageCell {
  status: CoverageStatus;
  rows: number;
}
interface CoverageMonth {
  month: string;
  label: string;
  orders: CoverageCell;
  payments: CoverageCell;
  ads: CoverageCell;
}
interface CoverageAccount {
  accountId: string;
  label: string;
  canonical: string;
  platforms: Array<{ platform: string; months: CoverageMonth[] }>;
}

const PLATFORMS = ["Meesho", "Flipkart", "Amazon", "Myntra"] as const;

const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;

function sumMonths(entries: BreakdownEntry[], monthFilter: string): MonthPoint[] {
  if (entries.length === 0) return [];
  const base = entries[0].months;
  const rows = base.map((b, i) => ({
    month: b.month,
    label: b.label,
    orders: entries.reduce((s, e) => s + e.months[i].orders, 0),
    sales: round2(entries.reduce((s, e) => s + e.months[i].sales, 0)),
    settlement: round2(entries.reduce((s, e) => s + e.months[i].settlement, 0)),
    ads: round2(entries.reduce((s, e) => s + e.months[i].ads, 0)),
    profit: round2(entries.reduce((s, e) => s + e.months[i].profit, 0)),
    returnOrders: entries.reduce((s, e) => s + e.months[i].returnOrders, 0),
    rtoOrders: entries.reduce((s, e) => s + e.months[i].rtoOrders, 0),
    awaitingPayment: entries.reduce((s, e) => s + e.months[i].awaitingPayment, 0),
  }));
  return monthFilter === "All" ? rows : rows.filter((r) => r.month === monthFilter);
}

function StatCard({ label, value, sub, valueClass }: { label: string; value: string; sub?: string; valueClass?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-neutral-200 bg-white px-3 py-3 sm:px-4">
      <p className="text-[11px] font-bold uppercase leading-tight tracking-wide text-neutral-500">{label}</p>
      <p className={cn("mt-1 truncate text-xl font-black tabular-nums text-neutral-900 sm:text-2xl", valueClass)}><DashboardNumber value={value} /></p>
      {sub && <p className="mt-0.5 truncate text-[11px] font-medium text-neutral-500">{sub}</p>}
    </div>
  );
}

const STATUS_STYLE: Record<CoverageStatus, string> = {
  Imported: "bg-emerald-500/10 text-emerald-700",
  Partial: "bg-amber-500/15 text-amber-700",
  Missing: "bg-red-500/10 text-red-600",
};

function CoverageChip({ label, cell }: { label: string; cell: CoverageCell }) {
  return (
    <span
      title={`${label}: ${cell.status}${cell.rows > 0 ? ` · ${cell.rows} rows` : ""}`}
      className={cn("inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold", STATUS_STYLE[cell.status])}
    >
      {label} {cell.status === "Imported" ? "✓" : cell.status === "Partial" ? "◐" : "✕"}
    </span>
  );
}

export function ReconciliationAnalyticsSection() {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [breakdown, setBreakdown] = useState<BreakdownEntry[] | null>(null);
  const [coverage, setCoverage] = useState<CoverageAccount[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [coverageFailed, setCoverageFailed] = useState(false);
  const [accountFilter, setAccountFilter] = useState("Both");
  const [platformFilter, setPlatformFilter] = useState("All");
  const [monthFilter, setMonthFilter] = useState("All");
  const seqRef = useRef(0);

  useEffect(() => {
    const seq = ++seqRef.current;
    apiFetch("/api/accounts")
      .then((r) => r.json())
      .then(async (json) => {
        const shops: AccountOption[] = (json.data || [])
          .filter((a: any) => !a.unmapped)
          .map((a: any) => ({ id: a.id, label: a.label || a.name, canonical: a.canonical }));
        if (seq !== seqRef.current) return;
        setAccounts(shops);
        if (shops.length === 0) throw new Error("no accounts");
        const ids = shops.map((a) => a.id).join(",");
        const res = await apiFetch(`/api/reconciliation/monthly-profit?platform=All&accounts=${ids}`, {
          headers: { "x-account-id": shops[0].id },
        });
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error("monthly-profit failed");
        if (seq !== seqRef.current) return;
        setBreakdown(data.breakdown || []);
      })
      .catch(() => {
        if (seq === seqRef.current) setFailed(true);
      });

    apiFetch("/api/reconciliation/import-coverage")
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok || !data.success) throw new Error("coverage failed");
        if (seq !== seqRef.current) return;
        setCoverage(data.grid || []);
      })
      .catch(() => {
        if (seq === seqRef.current) setCoverageFailed(true);
      });
  }, []);

  const selectedEntries = useMemo(
    () =>
      (breakdown || []).filter(
        (e) =>
          (accountFilter === "Both" || e.accountId === accountFilter) &&
          (platformFilter === "All" || e.platform === platformFilter),
      ),
    [breakdown, accountFilter, platformFilter],
  );

  const graphRows = useMemo(() => sumMonths(selectedEntries, "All"), [selectedEntries]);
  const cardRows = useMemo(() => sumMonths(selectedEntries, monthFilter), [selectedEntries, monthFilter]);

  const totals = useMemo(() => {
    const t = {
      orders: 0, sales: 0, settlement: 0, ads: 0, profit: 0,
      returnOrders: 0, rtoOrders: 0, awaitingPayment: 0,
    };
    for (const r of cardRows) {
      t.orders += r.orders;
      t.sales = round2(t.sales + r.sales);
      t.settlement = round2(t.settlement + r.settlement);
      t.ads = round2(t.ads + r.ads);
      t.profit = round2(t.profit + r.profit);
      t.returnOrders += r.returnOrders;
      t.rtoOrders += r.rtoOrders;
      t.awaitingPayment += r.awaitingPayment;
    }
    return t;
  }, [cardRows]);

  const unavailable = failed && !breakdown;
  const loading = !breakdown && !unavailable;
  const maxBar = Math.max(1, ...graphRows.flatMap((r) => [Math.abs(r.sales), Math.abs(r.settlement), Math.abs(r.profit)]));
  const pct = (n: number) => (totals.orders > 0 ? `${((n / totals.orders) * 100).toFixed(1)}%` : "—");
  const payoutGap = round2(totals.sales - totals.settlement);
  const monthOptions = [
    { value: "All", label: "Last 6 Months" },
    ...graphRows.map((r) => ({ value: r.month, label: r.label })),
  ];

  const coverageRows = (coverage || []).filter(
    (a) => accountFilter === "Both" || a.accountId === accountFilter,
  );

  return (
    <Card className="h-full transition-all duration-300 hover:shadow-[0_16px_40px_rgba(16,16,16,0.10)]">
      <CardContent className="flex h-full flex-col p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <BarChart3 className="h-4 w-4" aria-hidden /> Reconciliation Analytics
            </p>
            <p className="mt-1 text-xs font-medium text-muted-foreground">
              Imported reconciliation · same source as Finance &gt; Reconciliation · profit counted in order month
            </p>
          </div>
          <Link
            href="/finance?tab=reconciliation"
            className="inline-flex items-center gap-1 text-xs font-bold text-neutral-600 hover:text-neutral-900"
          >
            Open Reconciliation <ArrowUpRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3">
          <FilterSelect
            label="Account"
            value={accountFilter}
            onChange={setAccountFilter}
            options={[
              { value: "Both", label: "Both Accounts" },
              ...accounts.map((a) => ({ value: a.id, label: a.label })),
            ]}
          />
          <FilterSelect
            label="Platform"
            value={platformFilter}
            onChange={setPlatformFilter}
            options={[
              { value: "All", label: "All Platforms" },
              ...PLATFORMS.map((p) => ({ value: p, label: p })),
            ]}
          />
          <FilterSelect label="Date" value={monthFilter} onChange={setMonthFilter} options={monthOptions} />
        </div>

        {loading ? (
          <Skeleton className="mt-4 h-56 w-full" />
        ) : unavailable ? (
          <p className="mt-4 rounded-2xl border border-red-200 bg-red-50 px-4 py-6 text-center text-sm font-bold text-red-600">
            Unavailable — reconciliation data could not be loaded. No numbers are shown instead of fake zeros.
          </p>
        ) : (
          <>
            <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-4">
              <StatCard label="Sales" value={formatINR(totals.sales)} sub={`${totals.orders} units`} />
              <StatCard label="Settlement" value={formatINR(totals.settlement)} sub="Bank settlement, imported" />
              <StatCard
                label="Realized Profit / Loss"
                value={formatINR(totals.profit)}
                sub="After costs, ads and fees"
                valueClass={totals.profit < 0 ? "text-red-600" : "text-emerald-600"}
              />
              <StatCard label="Ad Spend" value={formatINR(Math.abs(totals.ads))} sub="Imported ads cost" />
              <StatCard label="Returns" value={`${totals.returnOrders} · ${pct(totals.returnOrders)}`} sub="Imported reconciliation" />
              <StatCard label="RTO" value={`${totals.rtoOrders} · ${pct(totals.rtoOrders)}`} sub="Imported reconciliation" />
              <StatCard
                label="Payout Gap"
                value={formatINR(payoutGap)}
                sub="Sales minus settlement (fees and returns included)"
              />
              <StatCard
                label="Pending Settlement"
                value={String(totals.awaitingPayment)}
                sub="Delivered units awaiting settlement"
              />
            </div>

            {/* Month-wise graph: Sales / Settlement / Realized Profit */}
            <div className="mt-5">
              <div className="flex flex-wrap items-center gap-4 text-[11px] font-bold text-neutral-500">
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Sales</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-sky-500" /> Settlement</span>
                <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-violet-500" /> Realized Profit / Loss</span>
              </div>
              <div className="mt-3 grid grid-cols-6 items-end gap-2 sm:gap-4" role="img" aria-label="Month-wise sales, settlement and realized profit graph">
                {graphRows.map((r) => (
                  <div key={r.month} className="min-w-0">
                    <div className="flex h-36 items-end justify-center gap-1 border-b border-neutral-200 pb-0 sm:h-44">
                      {[
                        { v: r.sales, cls: "bg-emerald-500", name: "Sales" },
                        { v: r.settlement, cls: "bg-sky-500", name: "Settlement" },
                        { v: r.profit, cls: r.profit < 0 ? "bg-red-500" : "bg-violet-500", name: "Profit" },
                      ].map((bar) => (
                        <div
                          key={bar.name}
                          title={`${r.label} ${bar.name}: ${formatINR(bar.v)}`}
                          className={cn("dashboard-month-bar w-2.5 rounded-t sm:w-4", bar.cls)}
                          style={{ height: `${Math.max(2, (Math.abs(bar.v) / maxBar) * 100)}%` }}
                        />
                      ))}
                    </div>
                    <p className="mt-1.5 truncate text-center text-[10px] font-bold text-neutral-500 sm:text-[11px]">{r.label}</p>
                    <p className={cn("truncate text-center text-[10px] font-black tabular-nums sm:text-[11px]", r.profit < 0 ? "text-red-600" : "text-emerald-600")}>
                      <DashboardNumber value={formatINR(r.profit)} />
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* 6-month import coverage grid */}
        <div className="mt-6">
          <p className="text-sm font-semibold text-muted-foreground">Import Coverage · Last 6 Months</p>
          <p className="mt-1 text-xs font-medium text-muted-foreground">
            Imported = dated rows present · Partial = failed rows in upload or undated rows · Missing = no rows for that month
          </p>
          {!coverage && !coverageFailed ? (
            <Skeleton className="mt-3 h-40 w-full" />
          ) : coverageFailed && !coverage ? (
            <p className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-4 text-center text-sm font-bold text-red-600">
              Unavailable — import coverage could not be loaded.
            </p>
          ) : (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left">
                <thead>
                  <tr className="border-b border-neutral-200 text-[11px] font-bold uppercase tracking-wide text-neutral-500">
                    <th className="py-2 pr-3">Account · Platform</th>
                    {(coverageRows[0]?.platforms[0]?.months || []).map((m) => (
                      <th key={m.month} className="px-2 py-2">{m.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {coverageRows.flatMap((account) =>
                    account.platforms
                      .filter((p) => platformFilter === "All" || p.platform === platformFilter)
                      .map((p) => (
                        <tr key={`${account.accountId}-${p.platform}`} className="border-b border-neutral-100 align-top">
                          <td className="whitespace-nowrap py-2.5 pr-3 text-xs font-bold text-neutral-800">
                            {account.label.replace("Rehanza ", "")} · {p.platform}
                          </td>
                          {p.months.map((m) => (
                            <td key={m.month} className="px-2 py-2.5">
                              <div className="flex flex-wrap gap-1">
                                <CoverageChip label="Orders" cell={m.orders} />
                                <CoverageChip label="Payments" cell={m.payments} />
                                <CoverageChip label="Ads" cell={m.ads} />
                              </div>
                            </td>
                          ))}
                        </tr>
                      )),
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
