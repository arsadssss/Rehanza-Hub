import { redirect } from 'next/navigation';

// QA-20: legacy alias keeps the caller's scope (account/platform/date
// params) instead of dropping it on the canonical tab.
export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    if (typeof v === 'string') sp.set(k, v);
  }
  sp.set('tab', 'reconciliation');
  redirect(`/finance${sp.toString() ? `?${sp.toString()}` : ''}`);
}
