'use client';

import React, { useState, useEffect } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/apiFetch';
import {
  Trash2,
  AlertTriangle,
  ShieldCheck,
  Loader2,
  FileSpreadsheet,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ReconPlatform } from '@/lib/reconciliation/platform';

interface ResetReconciliationDialogProps {
  accountId: string | null;
  platform?: ReconPlatform;
  accountName: string;
  onResetComplete: () => void;
  className?: string;
  compact?: boolean;
}

export function ResetReconciliationDialog({
  accountId,
  platform = 'Meesho',
  accountName,
  onResetComplete,
  className,
  compact = false,
}: ResetReconciliationDialogProps) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewCounts, setPreviewCounts] = useState<{
    uploads: number;
    transactions: number;
    ordersRaw: number;
    paymentsRaw: number;
    adsRaw: number;
    skuMasterCount: number;
  } | null>(null);

  // Fetch data preview when dialog opens
  useEffect(() => {
    if (open && accountId) {
      setPreviewLoading(true);
      apiFetch(`/api/reconciliation/reset?platform=${platform}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.success && data.counts) {
            setPreviewCounts(data.counts);
          }
        })
        .catch((err) => console.error('Failed to preview reset counts:', err))
        .finally(() => setPreviewLoading(false));
    }
  }, [open, accountId, platform]);

  const handleReset = async () => {
    if (!accountId || isResetting) return;

    setIsResetting(true);
    try {
      const res = await apiFetch(`/api/reconciliation/reset?platform=${platform}`, {
        method: 'POST',
      });

      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        toast({
          title: 'Reconciliation Data Cleared',
          description: `Successfully reset ${platform} reports for ${accountName}. SKU Cost Master (${data.skuMasterPreserved?.totalSkus ?? 'all'} SKUs) preserved intact.`,
        });
        setOpen(false);
        onResetComplete();
      } else {
        throw new Error(data.message || 'Failed to reset reconciliation data.');
      }
    } catch (error: any) {
      console.error('Reset reconciliation error:', error);
      toast({
        variant: 'destructive',
        title: 'Reset Failed',
        description: error.message || 'An error occurred while resetting reconciliation data.',
      });
    } finally {
      setIsResetting(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          title="Reset Data"
          aria-label="Reset Data"
          className={cn(
            compact
              ? 'h-9 w-9 p-0 rounded-full border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 hover:text-rose-600 transition-all shadow-sm flex items-center justify-center'
              : 'h-9 px-3.5 rounded-full border-rose-500/30 bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 hover:text-rose-600 transition-all font-medium text-xs shadow-sm',
            className
          )}
        >
          <Trash2 className={cn('text-rose-600', compact ? 'h-4 w-4' : 'h-3.5 w-3.5 mr-1.5')} />
          {!compact && <span>Reset Data</span>}
        </Button>
      </AlertDialogTrigger>

      <AlertDialogContent className="max-w-md border-border bg-card text-foreground shadow-xl p-6 rounded-[1.5rem]">
        <AlertDialogHeader className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-full bg-rose-500/10 flex items-center justify-center text-rose-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <AlertDialogTitle className="text-lg font-bold text-foreground tracking-tight">
                  Reset Reconciliation Data
                </AlertDialogTitle>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <Badge
                    variant="outline"
                    className="rounded-full border-border bg-card text-muted-foreground text-[10px] px-2.5 py-0.5 font-semibold"
                  >
                    Account: {accountName}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="rounded-full border-rose-500/30 bg-rose-500/10 text-rose-600 text-[10px] px-2.5 py-0.5 font-semibold"
                  >
                    Irreversible
                  </Badge>
                </div>
              </div>
            </div>
          </div>

          <AlertDialogDescription className="text-sm text-muted-foreground leading-relaxed pt-1">
            This will permanently remove previously uploaded {platform} reconciliation reports (Orders,
            Payments, Ads), raw staging records, and calculated transactions for{' '}
            <span className="font-semibold text-foreground">{accountName}</span>.
          </AlertDialogDescription>
        </AlertDialogHeader>

        {/* Data to be Cleared Preview */}
        <div className="bg-muted/50 border border-border rounded-[1.25rem] p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between text-foreground font-semibold pb-1 border-b border-border">
            <span>Reconciliation Data to Clear</span>
            {previewLoading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
            ) : (
              <span className="text-[11px] text-muted-foreground">Scoped to {accountName}</span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center pt-1">
            <div className="bg-card rounded-xl p-2 border border-border">
              <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                Uploads
              </div>
              <div className="text-base font-black text-rose-600 mt-0.5">
                {previewCounts ? previewCounts.uploads : '—'}
              </div>
            </div>
            <div className="bg-card rounded-xl p-2 border border-border">
              <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                Transactions
              </div>
              <div className="text-base font-black text-rose-600 mt-0.5">
                {previewCounts ? previewCounts.transactions : '—'}
              </div>
            </div>
            <div className="bg-card rounded-xl p-2 border border-border">
              <div className="text-[10px] text-muted-foreground uppercase font-bold tracking-wider">
                Raw Staging
              </div>
              <div className="text-base font-black text-rose-600 mt-0.5">
                {previewCounts
                  ? previewCounts.ordersRaw + previewCounts.paymentsRaw + previewCounts.adsRaw
                  : '—'}
              </div>
            </div>
          </div>
        </div>

        {/* Critical Safety Boundaries Reassurance */}
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-[1.25rem] p-3.5 space-y-2 text-xs">
          <div className="flex items-center gap-2 text-emerald-600 font-bold">
            <ShieldCheck className="h-4 w-4 text-emerald-600 flex-shrink-0" />
            <span>Strict Data Safety Boundaries</span>
          </div>

          <ul className="space-y-1.5 text-[11px] text-muted-foreground">
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>
                <strong className="text-foreground">SKU Cost Master Preserved:</strong> All configured
                SKUs (including{' '}
                <span className="text-amber-600 font-mono text-[10px]">
                  Color-Purple-3in1 @ ₹185 / ₹15
                </span>
                ) remain completely intact.
              </span>
            </li>
            <li className="flex items-start gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 flex-shrink-0 mt-0.5" />
              <span>
                <strong className="text-foreground">CRM Data Untouched:</strong> Orders, Returns, Tasks,
                Expenses, Inventory, and Marketplace connections are never touched.
              </span>
            </li>
          </ul>
        </div>

        <AlertDialogFooter className="pt-2 gap-2 sm:gap-0">
          <AlertDialogCancel
            disabled={isResetting}
            className="border-border bg-card text-foreground hover:bg-muted hover:text-foreground rounded-full h-9 px-4 text-xs"
          >
            Cancel
          </AlertDialogCancel>
          <Button
            type="button"
            disabled={isResetting}
            onClick={handleReset}
            className="bg-rose-600 hover:bg-rose-700 text-white rounded-full h-9 text-xs font-bold"
          >
            {isResetting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                Resetting Data...
              </>
            ) : (
              <>
                <Trash2 className="h-3.5 w-3.5 mr-1.5" />
                Confirm Reset
              </>
            )}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
