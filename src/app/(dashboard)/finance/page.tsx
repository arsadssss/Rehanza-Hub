import { Suspense } from 'react';
import { FinanceWorkspace } from '@/components/finance/finance-workspace';

export default function FinancePage() {
  return (
    <Suspense>
      <FinanceWorkspace />
    </Suspense>
  );
}
