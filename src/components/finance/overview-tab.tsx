'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowDownCircle, TrendingUp, Wallet } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/apiFetch';
import {
  resolveActiveAccount,
  getStoredAccountId,
  ACTIVE_ACCOUNT_CHANGED_EVENT,
} from '@/lib/account';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';

type OverviewCard = {
  title: string;
  value: number | null;
  icon: React.ElementType;
  tone: 'black' | 'orange' | 'white';
  href: string;
};

export function FinanceOverview() {
  const [totalReceived, setTotalReceived] = useState<number | null>(null);
  const [netCashFlow, setNetCashFlow] = useState<number | null>(null);
  const [totalExpenses, setTotalExpenses] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchOverview = useCallback(async (accountId: string) => {
    setLoading(true);
    setError(null);
    try {
      const headers = { 'x-account-id': accountId };
      const [paymentsRes, financeRes] = await Promise.all([
        apiFetch('/api/payments-summary', { headers }),
        apiFetch('/api/finance-summary', { headers }),
      ]);
      if (!paymentsRes.ok || !financeRes.ok) {
        throw new Error('Failed to fetch finance overview');
      }
      const paymentsData = await paymentsRes.json();
      const financeData = await financeRes.json();
      setTotalReceived(Number(paymentsData.total_received) || 0);
      setNetCashFlow(Number(financeData.net_cash_flow) || 0);
      setTotalExpenses(Number(financeData.total_expenses) || 0);
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch finance overview');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      const acc = await resolveActiveAccount();
      const accountId = acc?.id || getStoredAccountId();
      if (!cancelled && accountId) {
        fetchOverview(accountId);
      } else if (!cancelled) {
        setLoading(false);
        setError('Account not selected');
      }
    }
    init();

    const handleAccountChange = (e: any) => {
      const freshId = e?.detail?.id || getStoredAccountId();
      if (freshId) fetchOverview(freshId);
    };
    window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
    return () => {
      cancelled = true;
      window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
    };
  }, [fetchOverview]);

  const cards: OverviewCard[] = [
    {
      title: 'Total Payment Received',
      value: totalReceived,
      icon: Wallet,
      tone: 'black',
      href: '/finance?tab=payouts',
    },
    {
      title: 'Net Cash Flow',
      value: netCashFlow,
      icon: TrendingUp,
      tone: 'orange',
      href: '/finance?tab=expenses',
    },
    {
      title: 'Total Expenses',
      value: totalExpenses,
      icon: ArrowDownCircle,
      tone: 'white',
      href: '/finance?tab=expenses',
    },
  ];

  return (
    <div className="space-y-4">
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-6">
        {cards.map((card) => (
          <Link key={card.title} href={card.href} className="block focus:outline-none">
            <Card
              className={cn(
                'h-full overflow-hidden transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_16px_40px_rgba(16,16,16,0.12)]',
                card.tone === 'black' && 'finexy-card-black',
                card.tone === 'orange' && 'finexy-card-orange'
              )}
            >
              {loading ? (
                <div className="p-6 flex items-center justify-between">
                  <Skeleton className={cn("h-10 w-40", card.tone === 'white' ? "bg-muted" : "bg-white/20")} />
                </div>
              ) : (
                <div className="p-6 flex items-center justify-between">
                  <div>
                    <h3 className={cn("text-[11px] font-black uppercase tracking-[0.14em]", card.tone === 'white' ? "text-muted-foreground" : "finexy-sub")}>
                      {card.title}
                    </h3>
                    <p className={cn("text-3xl sm:text-4xl font-black font-headline tracking-tight mt-2", card.tone === 'white' ? "text-foreground" : "text-white")}>
                      {card.value === null ? '—' : formatINR(card.value)}
                    </p>
                  </div>
                  <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-full", card.tone === 'white' ? "bg-primary/10 text-primary" : "bg-white/15 text-white")}>
                      <card.icon className="h-5 w-5" />
                    </div>
                </div>
              )}
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
