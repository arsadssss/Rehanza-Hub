"use client";

import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { apiFetch } from '@/lib/apiFetch';
import { useToast } from '@/hooks/use-toast';

type Counts = Record<string, number | null>;

const LABELS: Record<string, string> = {
  meesho_orders: 'Meesho orders',
  meesho_payments: 'Meesho payments',
  meesho_sync_history: 'Sync history',
  meesho_order_notifications: 'Notifications',
  marketplace_connections: 'Connections',
};

export function MeeshoCleanupButton() {
  const { toast } = useToast();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ before: Counts; after: Counts } | null>(null);

  const runCleanup = async () => {
    setBusy(true);
    try {
      const res = await apiFetch('/api/admin/meesho-cleanup', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'DELETE_OLD_MEESHO_DATA' }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'Cleanup failed');
      }
      setResult({ before: data.before || {}, after: data.after || {} });
      setConfirming(false);
      toast({ title: 'Old Meesho data deleted' });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Delete failed',
        description: error.message,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="overflow-hidden">
      <CardHeader className="p-5 pb-2 sm:p-6 sm:pb-2">
        <CardTitle className="text-base font-semibold tracking-tight">Old Meesho Data</CardTitle>
        <CardDescription className="text-sm">
          Deletes only the old Meesho connection data. Payouts and listings are not touched.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 p-5 pt-4 sm:p-6 sm:pt-4">
        {confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-medium">Delete old Meesho data?</span>
            <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={runCleanup}>
              {busy ? 'Deleting...' : 'Yes, delete'}
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button type="button" variant="destructive" size="sm" onClick={() => setConfirming(true)}>
            Delete Old Meesho Data
          </Button>
        )}
        {result && (
          <ul className="space-y-1 text-sm text-muted-foreground">
            {Object.keys(LABELS).map((key) => (
              <li key={key}>
                {LABELS[key]}: {result.before[key] ?? '—'} → {result.after[key] ?? '—'}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
