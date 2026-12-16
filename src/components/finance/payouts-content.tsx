"use client"

import React, { useEffect, useState, useCallback, useMemo } from 'react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  resolveActiveAccount,
  getStoredAccountId,
  setStoredAccount,
  ACTIVE_ACCOUNT_CHANGED_EVENT,
} from '@/lib/account';

import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { PlusCircle, Pencil, Trash2, Wallet, Store, ShoppingBag, Check, CalendarRange, X } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AddPayoutModal } from '@/app/(dashboard)/payments/components/add-payout-modal';
import { AnimatedINR } from '@/components/finance/animated-inr';
import { apiFetch } from '@/lib/apiFetch';

const PLATFORMS = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'] as const;

type RangePreset = 'all' | 'this-month' | 'last-month' | '7d' | '30d' | 'month' | 'custom';

const PRESETS: { key: RangePreset; label: string }[] = [
  { key: 'all', label: 'All Time' },
  { key: 'this-month', label: 'This Month' },
  { key: 'last-month', label: 'Last Month' },
  { key: '7d', label: 'Last 7 Days' },
  { key: '30d', label: 'Last 30 Days' },
];

/** Local YYYY-MM-DD (no timezone shift). */
function toISODate(d: Date) {
  return format(d, 'yyyy-MM-dd');
}

function presetRange(preset: RangePreset): { from: string; to: string } {
  const now = new Date();
  const today = toISODate(now);
  switch (preset) {
    case 'this-month':
      return { from: toISODate(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
    case 'last-month':
      return {
        from: toISODate(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: toISODate(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    case '7d': {
      const d = new Date(now); d.setDate(d.getDate() - 6);
      return { from: toISODate(d), to: today };
    }
    case '30d': {
      const d = new Date(now); d.setDate(d.getDate() - 29);
      return { from: toISODate(d), to: today };
    }
    default:
      return { from: '', to: '' };
  }
}

/** Last 12 calendar months, newest first: value "yyyy-MM", label "December 2026". */
function last12Months() {
  const now = new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return { value: format(d, 'yyyy-MM'), label: format(d, 'MMMM yyyy') };
  });
}

function monthRange(value: string): { from: string; to: string } {
  const [y, m] = value.split('-').map(Number);
  return {
    from: toISODate(new Date(y, m - 1, 1)),
    to: toISODate(new Date(y, m, 0)),
  };
}

/**
 * Owner's shops. Account records carry only id + name (no email column),
 * so shops are matched to accounts by name; the email label is shown only
 * on a match. The main shop account is named exactly "Rehanza" (no "Shop"
 * keyword), so it is matched by exact name as well as the shop keyword.
 * Every other account (e.g. "Rehanza Cosmetics") still gets its own white
 * wallet card under its real name, with no invented email, so no account
 * or money is hidden.
 */
const SHOP_DEFS = [
  {
    key: 'shop',
    label: 'Rehanza Shop',
    email: 'rehanza.shop@gmail.com',
    match: /^\s*rehanza\s*$|shop/i,
    tone: 'black' as const,
    icon: Store,
  },
  {
    key: 'lifestyle',
    label: 'Rehanza Lifestyle',
    email: 'rehanzaofficial@gmail.com',
    match: /lifestyle|home|official/i,
    tone: 'orange' as const,
    icon: ShoppingBag,
  },
];

const DECEMBER_RESET_ENTRIES = [
  { accountKey: 'lifestyle', platform: 'Flipkart', amount: 1590.34, date: '2026-12-02', reference: 'Flipkart2 settled' },
  { accountKey: 'lifestyle', platform: 'Flipkart', amount: 615, date: '2026-12-08', reference: 'Flipkart2 prepaid settled' },
  { accountKey: 'lifestyle', platform: 'Flipkart', amount: 871.29, date: '2026-12-09', reference: 'Flipkart2 settled' },
  { accountKey: 'lifestyle', platform: 'Flipkart', amount: 287.44, date: '2026-12-11', reference: 'Flipkart2 settled' },
  { accountKey: 'lifestyle', platform: 'Flipkart', amount: 1014.64, date: '2026-12-14', reference: 'Flipkart2 settled' },
  { accountKey: 'lifestyle', platform: 'Meesho', amount: 14.22, date: '2026-12-07', reference: 'Meesho settled' },
  { accountKey: 'lifestyle', platform: 'Meesho', amount: 344.47, date: '2026-12-08', reference: 'Meesho settled' },
  { accountKey: 'lifestyle', platform: 'Meesho', amount: 334.70, date: '2026-12-10', reference: 'Meesho settled' },
  { accountKey: 'lifestyle', platform: 'Meesho', amount: 172.95, date: '2026-12-11', reference: 'Meesho settled' },
  { accountKey: 'lifestyle', platform: 'Meesho', amount: 352.07, date: '2026-12-16', reference: 'Meesho settled' },
  { accountKey: 'shop', platform: 'Flipkart', amount: 3393.81, date: '2026-12-04', reference: 'Flipkart1 settled' },
  { accountKey: 'shop', platform: 'Flipkart', amount: 666.35, date: '2026-12-04', reference: 'Flipkart1 settled' },
  { accountKey: 'shop', platform: 'Flipkart', amount: 368.54, date: '2026-12-07', reference: 'Flipkart1 settled' },
];

type PlatformTotal = { platform: string; total: number; count: number };

type ShopWallet = {
  accountId: string;
  accountName: string;
  label: string;
  email: string | null;
  tone: 'black' | 'orange' | 'white';
  icon: React.ElementType;
  total: number;
  byPlatform: PlatformTotal[];
};

export function PayoutsContent() {
  const { toast } = useToast();
  const [isMounted, setIsMounted] = useState(false);

  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [shops, setShops] = useState<ShopWallet[]>([]);
  const [shopsLoading, setShopsLoading] = useState(true);

  const [payouts, setPayouts] = useState<any[]>([]);
  const [totalReceived, setTotalReceived] = useState(0);
  const [loading, setLoading] = useState(true);

  const [isAddPayoutOpen, setIsAddPayoutOpen] = useState(false);
  const [resetArmed, setResetArmed] = useState(false);
  const [payoutToEdit, setPayoutToEdit] = useState<any>(null);
  const [itemToDelete, setItemToDelete] = useState<{ id: string; description: string } | null>(null);

  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [totalRows, setTotalRows] = useState(0);
  const [platformFilter, setPlatformFilter] = useState('all');
  // Applied date range driving the table fetch ('' = unbounded).
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [preset, setPreset] = useState<RangePreset>('all');
  const [selectedMonth, setSelectedMonth] = useState('');
  // Draft custom-range inputs; applied only on Apply.
  const [draftFrom, setDraftFrom] = useState('');
  const [draftTo, setDraftTo] = useState('');
  // Per-platform totals for the applied range (active shop only).
  const [rangeSummary, setRangeSummary] = useState<{ total: number; byPlatform: PlatformTotal[] } | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const months = useMemo(last12Months, []);

  const [activeAccountType] = useState<"Fashion">("Fashion");

  /** Wallet cards: every account's all-time in-hand total + platform split. */
  const fetchShops = useCallback(async () => {
    setShopsLoading(true);
    try {
      const res = await fetch('/api/accounts');
      const json = await res.json();
      const accounts: { id: string; name: string }[] =
        json.success && Array.isArray(json.data) ? json.data : [];

      const summaries = await Promise.all(
        accounts.map(async (acc) => {
          try {
            const r = await apiFetch(`/api/payments-summary?accountId=${encodeURIComponent(acc.id)}`, {
              headers: { 'x-account-id': acc.id },
            });
            const d = await r.json();
            return {
              total: Number(d.total_received) || 0,
              byPlatform: (Array.isArray(d.by_platform) ? d.by_platform : []) as PlatformTotal[],
            };
          } catch {
            return { total: 0, byPlatform: [] as PlatformTotal[] };
          }
        })
      );

      const used = new Set<string>();
      const wallets: ShopWallet[] = [];

      for (const def of SHOP_DEFS) {
        const idx = accounts.findIndex(
          (a) => !used.has(a.id) && def.match.test(a.name)
        );
        if (idx === -1) continue;
        used.add(accounts[idx].id);
        wallets.push({
          accountId: accounts[idx].id,
          accountName: accounts[idx].name,
          label: def.label,
          email: def.email,
          tone: def.tone,
          icon: def.icon,
          total: summaries[idx].total,
          byPlatform: summaries[idx].byPlatform,
        });
      }

      // Any remaining accounts as their own white cards, real name kept.
      accounts.forEach((acc, idx) => {
        if (used.has(acc.id)) return;
        wallets.push({
          accountId: acc.id,
          accountName: acc.name,
          label: acc.name,
          email: null,
          tone: 'white',
          icon: Wallet,
          total: summaries[idx].total,
          byPlatform: summaries[idx].byPlatform,
        });
      });

      setShops(wallets);
    } catch (e) {
      console.error('Failed to load shop wallets', e);
    } finally {
      setShopsLoading(false);
    }
  }, []);

  const fetchData = useCallback(async () => {
    if (!activeAccountId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        page: page.toString(),
        pageSize: pageSize.toString(),
        platform: platformFilter,
        fromDate: dateFrom,
        toDate: dateTo,
      });

      const res = await apiFetch(`/api/payments?${params.toString()}`);
      if (!res.ok) throw new Error('Failed to fetch payments data');
      const data = await res.json();

      setTotalReceived(data.totalPaymentReceived || 0);
      setPayouts(data.payouts || []);
      setTotalRows(data.total || 0);
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setLoading(false);
    }
  }, [toast, page, pageSize, platformFilter, dateFrom, dateTo, activeAccountId]);

  useEffect(() => {
    setIsMounted(true);

    async function initAccount() {
      const acc = await resolveActiveAccount();
      if (acc?.id) setActiveAccountId(acc.id);
    }
    initAccount();
    fetchShops();

    const handleAccountInit = (e: any) => {
      const freshId = e?.detail?.id || getStoredAccountId();
      if (freshId) setActiveAccountId(freshId);
    };

    window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountInit);
    return () => window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountInit);
  }, [fetchShops]);

  useEffect(() => {
    if (activeAccountId) fetchData();
  }, [fetchData, activeAccountId]);

  useEffect(() => {
    setPage(1);
  }, [platformFilter, dateFrom, dateTo, activeAccountId]);

  // Platform totals for the selected range (wallet cards stay all-time).
  useEffect(() => {
    if (!activeAccountId || (!dateFrom && !dateTo)) {
      setRangeSummary(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams();
        if (dateFrom) params.set('fromDate', dateFrom);
        if (dateTo) params.set('toDate', dateTo);
        const r = await apiFetch(`/api/payments-summary?${params.toString()}`, {
          headers: { 'x-account-id': activeAccountId },
        });
        const d = await r.json();
        if (!cancelled) {
          setRangeSummary({
            total: Number(d.total_received) || 0,
            byPlatform: (Array.isArray(d.by_platform) ? d.by_platform : []) as PlatformTotal[],
          });
        }
      } catch {
        if (!cancelled) setRangeSummary(null);
      }
    })();
    return () => { cancelled = true; };
  }, [activeAccountId, dateFrom, dateTo, refreshTick]);

  const activeShop = useMemo(
    () => shops.find((s) => s.accountId === activeAccountId) || null,
    [shops, activeAccountId]
  );
  const grandTotal = useMemo(() => shops.reduce((sum, s) => sum + s.total, 0), [shops]);

  const rangeActive = Boolean(dateFrom || dateTo);

  const platformTotal = useCallback(
    (platform: string) => {
      const source = rangeActive && rangeSummary ? rangeSummary.byPlatform : activeShop?.byPlatform;
      return source?.find(
        (p) => p.platform?.toLowerCase() === platform.toLowerCase()
      )?.total || 0;
    },
    [activeShop, rangeActive, rangeSummary]
  );

  const rangeLabel = useMemo(() => {
    switch (preset) {
      case 'this-month': return format(new Date(), 'MMMM yyyy');
      case 'last-month': {
        const d = new Date(); d.setMonth(d.getMonth() - 1);
        return format(d, 'MMMM yyyy');
      }
      case '7d': return 'Last 7 Days';
      case '30d': return 'Last 30 Days';
      case 'month':
        return months.find((m) => m.value === selectedMonth)?.label || 'Selected Month';
      case 'custom': {
        const f = dateFrom ? format(new Date(`${dateFrom}T00:00:00`), 'dd MMM yyyy') : '…';
        const t = dateTo ? format(new Date(`${dateTo}T00:00:00`), 'dd MMM yyyy') : '…';
        return `${f} – ${t}`;
      }
      default: return 'All Time';
    }
  }, [preset, selectedMonth, months, dateFrom, dateTo]);

  const applyPreset = (key: RangePreset) => {
    setPreset(key);
    if (key !== 'month') setSelectedMonth('');
    const { from, to } = presetRange(key);
    setDateFrom(from);
    setDateTo(to);
    setDraftFrom(from);
    setDraftTo(to);
  };

  const applyMonth = (value: string) => {
    setSelectedMonth(value);
    setPreset('month');
    const { from, to } = monthRange(value);
    setDateFrom(from);
    setDateTo(to);
    setDraftFrom(from);
    setDraftTo(to);
  };

  const applyCustomRange = () => {
    if (!draftFrom && !draftTo) return;
    // Swap if entered backwards so the range still makes sense.
    const [from, to] = draftFrom && draftTo && draftFrom > draftTo
      ? [draftTo, draftFrom]
      : [draftFrom, draftTo];
    setPreset('custom');
    setSelectedMonth('');
    setDateFrom(from);
    setDateTo(to);
    setDraftFrom(from);
    setDraftTo(to);
  };

  const clearRange = () => applyPreset('all');

  // All platform tabs (All/Amazon/Flipkart/Myntra) always show for
  // every shop; a platform with no entries shows the empty state instead
  // of disappearing.

  const selectShop = (shop: ShopWallet) => {
    if (shop.accountId === activeAccountId) return;
    // Existing mechanism: stores + cookie + ACTIVE_ACCOUNT_CHANGED_EVENT,
    // so every other page stays in sync with the selected shop.
    setStoredAccount({ id: shop.accountId, name: shop.accountName });
    setActiveAccountId(shop.accountId);
  };

  const refreshAll = useCallback(() => {
    fetchData();
    fetchShops();
    setRefreshTick((t) => t + 1);
  }, [fetchData, fetchShops]);

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    try {
      const res = await apiFetch(`/api/payments?id=${itemToDelete.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const errorData = await res.json();
        throw new Error(errorData.message);
      }
      toast({ title: 'Success', description: 'The payout has been deleted.' });
      refreshAll();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error deleting payout', description: error.message });
    } finally {
      setItemToDelete(null);
    }
  };

  const resetFilters = () => {
    setPlatformFilter('all');
    applyPreset('all');
  };

  if (!isMounted) {
    return <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6"><Skeleton className="h-32 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }

  const filtersActive = platformFilter !== 'all' || dateFrom || dateTo;

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
      <AddPayoutModal
        isOpen={isAddPayoutOpen || !!payoutToEdit}
        onClose={() => { setIsAddPayoutOpen(false); setPayoutToEdit(null); }}
        onSuccess={refreshAll}
        payout={payoutToEdit}
        accountType={activeAccountType}
      />

      <AlertDialog open={!!itemToDelete} onOpenChange={() => setItemToDelete(null)}>
        <AlertDialogContent className="bg-card border-border rounded-[1.5rem] text-foreground shadow-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
            <AlertDialogDescription>
              This will mark the item "{itemToDelete?.description}" as deleted. You cannot undo this action.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete} className="bg-destructive text-white hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Shop wallets */}
      {shopsLoading && shops.length === 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6">
          <Skeleton className="h-44 w-full rounded-[1.5rem]" />
          <Skeleton className="h-44 w-full rounded-[1.5rem]" />
        </div>
      ) : (
        <>
          <div className={cn("grid grid-cols-1 gap-4 sm:gap-6", shops.length === 2 ? "md:grid-cols-2" : shops.length > 2 ? "md:grid-cols-2 xl:grid-cols-3" : "")}>
            {shops.map((shop) => {
              const Icon = shop.icon;
              const selected = shop.accountId === activeAccountId;
              const dark = shop.tone !== 'white';
              return (
                <button
                  key={shop.accountId}
                  type="button"
                  onClick={() => selectShop(shop)}
                  aria-pressed={selected}
                  className={cn(
                    "text-left rounded-[1.5rem] p-5 sm:p-6 min-w-0 transition-all duration-300 hover:-translate-y-0.5",
                    shop.tone === 'black' && "finexy-card-black shadow-xl shadow-black/10",
                    shop.tone === 'orange' && "finexy-card-orange shadow-xl shadow-[#ff5a1f]/20",
                    shop.tone === 'white' && "bg-card border border-border shadow-sm",
                    selected
                      ? "ring-2 ring-[#ff5a1f] ring-offset-2 ring-offset-background"
                      : "opacity-90 hover:opacity-100"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={cn(
                        "flex h-11 w-11 shrink-0 items-center justify-center rounded-full",
                        dark ? "bg-white/15 text-white" : "bg-primary/10 text-primary"
                      )}>
                        <Icon className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className={cn("font-black text-base leading-tight truncate", dark ? "!text-white" : "text-foreground")}>
                          {shop.label}
                        </p>
                        <p className={cn("text-[11px] font-semibold truncate", dark ? "finexy-sub" : "text-muted-foreground")}>
                          {shop.email || 'Payout wallet'}
                        </p>
                      </div>
                    </div>
                    {selected && (
                      <span className={cn(
                        "flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-widest shrink-0",
                        dark ? "bg-white text-black" : "bg-[#ff5a1f] text-white"
                      )}>
                        <Check className="h-3 w-3" /> Active
                      </span>
                    )}
                  </div>

                  <p className={cn("tracking-[0.14em] uppercase text-[10px] font-black mt-5", dark ? "finexy-sub" : "text-muted-foreground")}>
                    In-Hand Total · All Time
                  </p>
                  <AnimatedINR
                    value={shop.total}
                    className={cn("block text-[28px] leading-tight sm:text-4xl font-black font-headline tracking-tight mt-1 break-words", dark ? "!text-white" : "text-foreground")}
                  />

                  <div className="flex flex-wrap gap-1.5 mt-4">
                    {PLATFORMS.map((p) => {
                      const total = shop.byPlatform.find(
                        (x) => x.platform?.toLowerCase() === p.toLowerCase()
                      )?.total || 0;
                      return (
                        <span
                          key={p}
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[10px] font-bold",
                            dark ? "bg-white/12 text-white" : "bg-muted text-muted-foreground"
                          )}
                        >
                          {p} · {formatINR(total)}
                        </span>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Combined grand total */}
          {shops.length > 1 && (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 px-5 sm:px-6 py-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <Wallet className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.14em] text-muted-foreground">
                      {shops.length === 2 ? 'Both Shops Combined · All Time' : 'All Shops Combined · All Time'}
                    </p>
                    <p className="text-xs font-semibold text-muted-foreground">
                      {shops.map((s) => s.label).join(' + ')}
                    </p>
                  </div>
                </div>
                <AnimatedINR
                  value={grandTotal}
                  className="text-2xl sm:text-3xl font-black font-headline tracking-tight text-foreground break-words min-w-0"
                />
              </div>
            </Card>
          )}
        </>
      )}

      <Card>
        <CardHeader className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <CardTitle className="text-base font-semibold">
              Payouts{activeShop ? ` — ${activeShop.label}` : ''}
            </CardTitle>
            {filtersActive && !loading && (
              <p className="text-xs font-semibold text-muted-foreground mt-1">
                {rangeActive ? `${rangeLabel}${platformFilter !== 'all' ? ` · ${platformFilter}` : ''} total` : 'Filtered total'}:{' '}
                <span className="text-foreground font-black">{formatINR(totalReceived)}</span>
                {' '}· {totalRows} payout{totalRows === 1 ? '' : 's'}
              </p>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2 shrink-0">
            <Button variant={resetArmed ? 'destructive' : 'outline'} className="w-full sm:w-auto" onClick={async () => {
              if (!resetArmed) { setResetArmed(true); toast({ title: 'Confirm karo', description: 'Purane payouts delete + December settled add. Pakka ho to button dobara dabao.' }); return; }
              setResetArmed(false);
              try {
                const res = await fetch('/api/payments/reset', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: 'DELETE_OLD_PAYOUTS', entries: DECEMBER_RESET_ENTRIES }) });
                const data = await res.json();
                if (!res.ok || !data.success) throw new Error(data.error || data.message || 'Reset failed');
                toast({ title: 'Payouts reset ho gaya', description: `${data.deleted} purane delete, ${data.added} December wale add, ${data.skippedDuplicate} duplicate skip` });
                window.location.reload();
              } catch (e: any) {
                toast({ title: 'Reset nahi hua', description: e.message, variant: 'destructive' });
              }
            }}>{resetArmed ? 'Pakka? December Reset' : 'December Reset'}</Button>
            <Button className="w-full sm:w-auto" onClick={() => setIsAddPayoutOpen(true)}><PlusCircle className="mr-2 h-4 w-4" /> Add Payout</Button>
          </div>
        </CardHeader>
        <CardContent>
          {/* Platform pill tabs */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            {[{ key: 'all', label: 'All', total: rangeActive && rangeSummary ? rangeSummary.total : activeShop?.total || 0 },
              ...PLATFORMS.map((p) => ({ key: p, label: p, total: platformTotal(p) }))
            ].map((tab) => {
              const selected = platformFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setPlatformFilter(tab.key)}
                  aria-pressed={selected}
                  className={cn(
                    "max-w-full rounded-full px-3.5 sm:px-4 py-2 text-xs font-black transition-all duration-300",
                    selected
                      ? "bg-[#111111] text-white shadow-lg shadow-black/15 scale-[1.03]"
                      : "bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  )}
                >
                  {tab.label}
                  <span className={cn("ml-1.5 font-bold", selected ? "text-[#ff8a50]" : "text-muted-foreground/80")}>
                    {formatINR(tab.total)}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Date range: presets + month + custom */}
          <div className="mb-4 space-y-3">
            <div className="flex items-center gap-2 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <CalendarRange className="h-4 w-4 shrink-0 text-muted-foreground" />
              {PRESETS.map((p) => {
                const selected = preset === p.key;
                return (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyPreset(p.key)}
                    aria-pressed={selected}
                    className={cn(
                      "shrink-0 rounded-full px-3.5 sm:px-4 py-2 text-xs font-black transition-all duration-300",
                      selected
                        ? "bg-[#111111] text-white shadow-lg shadow-black/15 scale-[1.03]"
                        : "bg-muted text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                    )}
                  >
                    {p.label}
                  </button>
                );
              })}
              {/* key remounts on clear so Radix drops the old month label (All Time bug) */}
              <Select key={selectedMonth || 'month-none'} value={selectedMonth || undefined} onValueChange={applyMonth}>
                <SelectTrigger
                  aria-label="Select month"
                  className={cn(
                    "h-9 w-[170px] shrink-0 rounded-full border-0 text-xs font-black shadow-none focus:ring-0",
                    preset === 'month'
                      ? "bg-[#111111] text-white [&>span]:text-white"
                      : "bg-muted text-muted-foreground"
                  )}
                >
                  <SelectValue placeholder="Month wise…" />
                </SelectTrigger>
                <SelectContent className="rounded-[1rem]">
                  {months.map((m) => (
                    <SelectItem key={m.value} value={m.value}>{m.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <Input
                  type="date"
                  value={draftFrom}
                  max={draftTo || undefined}
                  onChange={(e) => setDraftFrom(e.target.value)}
                  aria-label="From date"
                  className="min-w-0"
                />
                <span className="text-xs font-black text-muted-foreground shrink-0">to</span>
                <Input
                  type="date"
                  value={draftTo}
                  min={draftFrom || undefined}
                  onChange={(e) => setDraftTo(e.target.value)}
                  aria-label="To date"
                  className="min-w-0"
                />
              </div>
              <div className="flex gap-2 shrink-0">
                <Button
                  className="flex-1 sm:flex-none"
                  onClick={applyCustomRange}
                  disabled={!draftFrom && !draftTo}
                >
                  Apply
                </Button>
                {filtersActive && (
                  <Button variant="outline" className="flex-1 sm:flex-none" onClick={resetFilters}>
                    <X className="mr-1 h-4 w-4" /> Clear
                  </Button>
                )}
              </div>
            </div>

            {/* Selected-period total strip (wallet cards above stay all-time) */}
            {rangeActive && (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[1.25rem] bg-muted/60 px-4 py-3">
                <p className="text-xs font-semibold text-muted-foreground">
                  <span className="font-black text-foreground">{rangeLabel}</span>
                  {platformFilter !== 'all' ? ` · ${platformFilter}` : ''} total:{' '}
                  <span className="font-black text-foreground">{formatINR(totalReceived)}</span>
                  {' '}· {totalRows} payout{totalRows === 1 ? '' : 's'}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PLATFORMS.map((pl) => (
                    <span key={pl} className="rounded-full bg-card px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
                      {pl} · {formatINR(platformTotal(pl))}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={clearRange}
                  className="ml-auto text-[11px] font-black text-[#ff5a1f] hover:underline shrink-0"
                >
                  All Time dekhein
                </button>
              </div>
            )}
          </div>

          <div className="rounded-[1.5rem] border border-border overflow-hidden bg-card max-w-full">
            <Table className="min-w-[640px]">
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Platform</TableHead>
                  <TableHead>Account Name</TableHead>
                  <TableHead>Reference ID</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="text-right w-[100px]">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <TableRow key={i}><TableCell colSpan={6}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                  ))
                ) : payouts.length > 0 ? (
                  payouts.map(p => (
                    <TableRow key={p.id}>
                      <TableCell>{format(new Date(p.payout_date), 'dd MMM yyyy')}</TableCell>
                      <TableCell><Badge variant="outline">{p.platform}</Badge></TableCell>
                      <TableCell><Badge variant="secondary">{p.account_name}</Badge></TableCell>
                      <TableCell className="font-mono text-xs break-all max-w-[180px]">{p.reference || 'N/A'}</TableCell>
                      <TableCell className="text-right font-bold text-emerald-600 whitespace-nowrap">{formatINR(p.amount)}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button variant="ghost" size="icon" onClick={() => setPayoutToEdit(p)}><Pencil className="h-4 w-4" /></Button>
                          <Button variant="ghost" size="icon" className="hover:bg-destructive/10 hover:text-destructive" onClick={() => setItemToDelete({ id: p.id, description: `Payout from ${p.platform} (${formatINR(p.amount)})` })}><Trash2 className="h-4 w-4" /></Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                ) : (
                  <TableRow>
                    <TableCell colSpan={6} className="h-28 text-center">
                      <Wallet className="mx-auto h-6 w-6 text-muted-foreground/60 mb-2" />
                      <p className="text-sm font-semibold text-foreground">
                        {rangeActive
                          ? `No ${platformFilter !== 'all' ? `${platformFilter} ` : ''}payouts in ${rangeLabel}${activeShop ? ` for ${activeShop.label}` : ''}.`
                          : platformFilter !== 'all'
                            ? `No ${platformFilter} payouts yet${activeShop ? ` for ${activeShop.label}` : ''}.`
                            : 'No payout records found.'}
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {rangeActive
                          ? 'Doosra month ya date range select karke dekhein.'
                          : 'Settlement aane par "Add Payout" se entry karein.'}
                      </p>
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-end gap-2 py-4">
            <span className="text-sm text-muted-foreground">
              {totalRows > 0 ? `Page ${page} of ${Math.ceil(totalRows / pageSize)}` : 'Page 0 of 0'}
            </span>
            <Button variant="outline" size="sm" onClick={() => setPage(p => p - 1)} disabled={page === 1}>Previous</Button>
            <Button variant="outline" size="sm" onClick={() => setPage(p => p + 1)} disabled={(page * pageSize) >= totalRows}>Next</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
