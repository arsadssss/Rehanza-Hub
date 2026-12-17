'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Wallet } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import dynamic from 'next/dynamic';
import { Skeleton } from '@/components/ui/skeleton';

// Only the active tab's code loads — previously all four tabs (incl.
// recharts via Expenses) shipped in the Finance first load.
const tabLoading = () => (
  <div className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-6 lg:px-8">
    <Skeleton className="h-32 w-full" />
    <Skeleton className="h-64 w-full" />
  </div>
);
const FinanceOverview = dynamic(
  () => import('./overview-tab').then((m) => m.FinanceOverview),
  { ssr: false, loading: tabLoading }
);
const ExpensesContent = dynamic(
  () => import('./expenses-content').then((m) => m.ExpensesContent),
  { ssr: false, loading: tabLoading }
);
const PayoutsContent = dynamic(
  () => import('./payouts-content').then((m) => m.PayoutsContent),
  { ssr: false, loading: tabLoading }
);
const ReconciliationContent = dynamic(
  () => import('./reconciliation-content').then((m) => m.ReconciliationContent),
  { ssr: false, loading: tabLoading }
);

type FinanceTab = 'overview' | 'expenses' | 'payouts' | 'reconciliation';

const VALID_TABS: FinanceTab[] = [
  'overview',
  'expenses',
  'payouts',
  'reconciliation',
];

export function FinanceWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();

  const requestedTab = searchParams.get('tab');
  const tab: FinanceTab = VALID_TABS.includes(requestedTab as FinanceTab)
    ? (requestedTab as FinanceTab)
    : 'overview';

  const changeTab = (value: string) => {
    router.replace(`/finance?tab=${value as FinanceTab}`, { scroll: false });
  };

  return (
    <Tabs value={tab} onValueChange={changeTab} className="flex-1">
      <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 lg:pt-8 max-w-7xl mx-auto">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-stretch lg:gap-6">
          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                  Finance
                </h1>
                <p className="text-sm text-muted-foreground">
                  Payouts, expenses and reconciliation in one place.
                </p>
              </div>
            </div>
            <TabsList className="flex w-full max-w-full justify-start gap-1 overflow-x-auto h-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-4 sm:max-w-xl sm:overflow-visible">
              <TabsTrigger value="overview" className="shrink-0 min-w-0 px-3 sm:px-4 text-xs sm:text-sm py-2">
                Overview
              </TabsTrigger>
              <TabsTrigger value="expenses" className="shrink-0 min-w-0 px-3 sm:px-4 text-xs sm:text-sm py-2">
                Expenses
              </TabsTrigger>
              <TabsTrigger value="payouts" className="shrink-0 min-w-0 px-3 sm:px-4 text-xs sm:text-sm py-2">
                Payouts
              </TabsTrigger>
              <TabsTrigger value="reconciliation" className="shrink-0 min-w-0 px-3 sm:px-4 text-xs sm:text-sm py-2">
                Reconciliation
              </TabsTrigger>
            </TabsList>
          </div>
          {/* Payouts tab par combined total card yahan (header right) portal hota hai */}
          {tab === 'payouts' && (
            <div id="finance-header-right" className="flex w-full shrink-0 lg:w-[46%]" />
          )}
        </div>
      </div>

      {tab === 'overview' && (
        <TabsContent value="overview">
          <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <FinanceOverview />
          </div>
        </TabsContent>
      )}
      {tab === 'expenses' && (
        <TabsContent value="expenses">
          <ExpensesContent />
        </TabsContent>
      )}
      {tab === 'payouts' && (
        <TabsContent value="payouts">
          <PayoutsContent />
        </TabsContent>
      )}
      {tab === 'reconciliation' && (
        <TabsContent value="reconciliation">
          <ReconciliationContent />
        </TabsContent>
      )}
    </Tabs>
  );
}
