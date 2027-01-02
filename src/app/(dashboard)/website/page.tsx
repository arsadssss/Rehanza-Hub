import { redirect } from 'next/navigation';

// QA-20: legacy alias keeps the caller's scope (account/platform/date
// params) instead of dropping it on the canonical tab.
export default async function WebsitePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) {
    if (typeof v === 'string') sp.set(k, v);
  }
  if (!sp.has('tab')) sp.set('tab', 'store');
  redirect(`/marketplace${sp.toString() ? `?${sp.toString()}` : ''}`);
}
