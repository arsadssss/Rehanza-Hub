'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Wallet } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FinanceOverview } from './overview-tab';
import { ExpensesContent } from './expenses-content';
import { PayoutsContent } from './payouts-content';
import { ReconciliationContent } from './reconciliation-content';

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
      <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 lg:pt-8 max-w-7xl mx-auto space-y-4">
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

      <TabsContent value="overview">
        <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <FinanceOverview />
        </div>
      </TabsContent>
      <TabsContent value="expenses">
        <ExpensesContent />
      </TabsContent>
      <TabsContent value="payouts">
        <PayoutsContent />
      </TabsContent>
      <TabsContent value="reconciliation">
        <ReconciliationContent />
      </TabsContent>
    </Tabs>
  );
}
