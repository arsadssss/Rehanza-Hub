'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { formatINRWithDecimals } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';
import { apiFetch } from '@/lib/apiFetch';
import { cn } from '@/lib/utils';
import {
  Coins,
  Search,
  CheckCircle2,
  AlertTriangle,
  Edit3,
  PlusCircle,
  RotateCcw,
  Sparkles,
  Package,
  ChevronDown,
} from 'lucide-react';
import { SkuMasterItem, SkuMasterSummary } from '@/lib/reconciliation/sku-master-service';

interface SkuCostMasterProps {
  accountId: string;
  onCostConfigured?: () => void;
  refreshTrigger?: number;
}

export function SkuCostMaster({
  accountId,
  onCostConfigured,
  refreshTrigger = 0,
}: SkuCostMasterProps) {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [skus, setSkus] = useState<SkuMasterItem[]>([]);
  const [summary, setSummary] = useState<SkuMasterSummary>({
    totalSkus: 0,
    configuredSkus: 0,
    pendingSkus: 0,
  });

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'configured' | 'pending'>('all');

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [activeItem, setActiveItem] = useState<SkuMasterItem | null>(null);
  const [modalProductName, setModalProductName] = useState('');
  const [modalCostPrice, setModalCostPrice] = useState('');
  const [modalPackagingCost, setModalPackagingCost] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  // Fetch SKU master data
  const fetchSkuMaster = useCallback(async (isRefresh = false) => {
    if (!accountId) return;
    if (isRefresh) setRefreshing(true);
    else setLoading(true);

    try {
      const res = await apiFetch(`/api/reconciliation/sku-master?limit=200`, {
        headers: { 'x-account-id': accountId },
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success) {
          setSkus(data.skus || []);
          setSummary(
            data.summary || {
              totalSkus: 0,
              configuredSkus: 0,
              pendingSkus: 0,
            }
          );
        }
      }
    } catch (err) {
      console.error('Failed to load SKU master data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [accountId]);

  useEffect(() => {
    fetchSkuMaster();
  }, [fetchSkuMaster, refreshTrigger]);

  // Open modal for editing or setting cost
  const handleOpenModal = (item: SkuMasterItem) => {
    setActiveItem(item);
    setModalProductName(item.productName || '');
    setModalCostPrice(
      item.costStatus === 'configured' && item.costPrice > 0 ? String(item.costPrice) : ''
    );
    setModalPackagingCost(
      item.costStatus === 'configured' && item.packagingCost > 0 ? String(item.packagingCost) : ''
    );
    setValidationError(null);
    setIsModalOpen(true);
  };

  // Save cost configuration
  const handleSaveCost = async () => {
    if (!activeItem || !accountId) return;

    // Validate inputs
    const costNum = parseFloat(modalCostPrice.trim());
    const pkgNum = parseFloat(modalPackagingCost.trim());

    if (isNaN(costNum) || !isFinite(costNum) || costNum < 0) {
      setValidationError('Please enter a valid non-negative number for Cost Price.');
      return;
    }

    if (isNaN(pkgNum) || !isFinite(pkgNum) || pkgNum < 0) {
      setValidationError('Please enter a valid non-negative number for Packaging Cost.');
      return;
    }

    setIsSaving(true);
    setValidationError(null);

    try {
      const res = await apiFetch('/api/reconciliation/sku-master', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-account-id': accountId,
        },
        body: JSON.stringify({
          sku: activeItem.sku,
          productName: modalProductName.trim() || undefined,
          costPrice: costNum,
          packagingCost: pkgNum,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        toast({
          title: 'SKU Cost Saved',
          description: `Configured ${activeItem.sku}. Recalculated ${data.affectedTransactions} transaction(s).`,
        });
        setIsModalOpen(false);
        fetchSkuMaster();
        onCostConfigured?.();
      } else {
        setValidationError(data.message || 'Failed to save SKU configuration');
      }
    } catch (err: any) {
      setValidationError(err.message || 'Error occurred while saving');
    } finally {
      setIsSaving(false);
    }
  };

  // Filtered list
  const filteredSkus = useMemo(() => {
    let list = skus;

    if (statusFilter !== 'all') {
      list = list.filter((s) => s.costStatus === statusFilter);
    }

    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      list = list.filter(
        (s) =>
          s.sku.toLowerCase().includes(q) ||
          (s.productName && s.productName.toLowerCase().includes(q))
      );
    }

    return list;
  }, [skus, statusFilter, searchTerm]);

  const STORAGE_KEY = 'rehanza_reconciliation_sku_cost_master_expanded';
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved !== null) {
        setIsExpanded(saved === 'true');
      }
    } catch {
      // ignore
    }
  }, []);

  const toggleExpanded = () => {
    setIsExpanded((prev) => {
      const next = !prev;
      try {
        sessionStorage.setItem(STORAGE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <div id="sku-cost-master-section" className="space-y-4">
      {/* 1. Header & Summary Bar */}
      <Card className="bg-card border-border rounded-[1.5rem] overflow-hidden shadow-sm transition-all">
        <CardHeader
          className={cn(
            'pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors cursor-pointer select-none',
            isExpanded ? 'border-b border-border' : ''
          )}
          onClick={toggleExpanded}
        >
          <div>
            <CardTitle className="text-base font-semibold text-foreground flex items-center gap-2">
              <Coins className="h-5 w-5 text-amber-600" />
              <span>SKU Cost Master</span>
            </CardTitle>
            <p className="text-sm text-muted-foreground mt-0.5">
              Set product cost and packaging once. Future reconciliation uploads automatically reuse these values.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Total SKUs pill */}
            <div className="px-3 py-1.5 rounded-full border border-border bg-card flex items-center gap-1.5 text-xs text-foreground">
              <Package className="h-3.5 w-3.5 text-primary" />
              <span className="font-semibold text-muted-foreground">Total:</span>
              <span className="font-black text-foreground">{loading ? "…" : summary.totalSkus}</span>
            </div>

            {/* Configured Pill */}
            <div className="px-3 py-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 flex items-center gap-2 text-xs">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span className="font-semibold text-foreground">Configured:</span>
              <span className="font-black text-foreground">{loading ? "…" : summary.configuredSkus}</span>
            </div>

            {/* Pending Pill (clickable to filter) */}
            <button
              onClick={(e) => {
                e.stopPropagation();
                if (!isExpanded) setIsExpanded(true);
                setStatusFilter('pending');
              }}
              className={cn(
                'px-3 py-1.5 rounded-full border flex items-center gap-2 text-xs transition-all',
                summary.pendingSkus > 0
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-600 hover:bg-amber-500/25 cursor-pointer animate-pulse'
                  : 'border-border bg-card text-muted-foreground'
              )}
            >
              <AlertTriangle className="h-4 w-4 text-amber-600" />
              <span className="font-semibold">Pending Setup:</span>
              <span className="font-black text-amber-600">{loading ? "…" : summary.pendingSkus}</span>
            </button>

            <Button
              onClick={(e) => {
                e.stopPropagation();
                fetchSkuMaster(true);
              }}
              disabled={refreshing || loading}
              size="sm"
              variant="outline"
              className="bg-card border-border text-foreground h-8 px-3 rounded-full hover:bg-muted"
              title="Refresh SKU Master"
            >
              <RotateCcw className={cn('h-3.5 w-3.5', refreshing && 'animate-spin')} />
            </Button>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={(e) => {
                e.stopPropagation();
                toggleExpanded();
              }}
              className="bg-card border border-border text-foreground hover:text-foreground hover:bg-muted h-8 px-2.5 rounded-full flex items-center gap-1.5 transition-colors"
              aria-label={isExpanded ? 'Collapse SKU Cost Master' : 'Expand SKU Cost Master'}
            >
              <span className="text-[11px] text-muted-foreground hidden sm:inline font-semibold">
                {isExpanded ? 'Collapse' : 'Expand'}
              </span>
              <ChevronDown
                className={cn(
                  'h-3.5 w-3.5 transition-transform duration-200 text-foreground',
                  isExpanded && 'rotate-180'
                )}
              />
            </Button>
          </div>
        </CardHeader>

        <div
          className={cn(
            'grid transition-[grid-template-rows,opacity] duration-300 ease-in-out',
            isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0 pointer-events-none'
          )}
        >
          <div className="overflow-hidden">

        {/* Pending Banner Alert if required */}
        {summary.pendingSkus > 0 && (
          <div className="bg-amber-500/10 border-b border-amber-500/20 px-6 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs text-amber-600 font-semibold">
              <AlertTriangle className="h-4 w-4 text-amber-600 flex-shrink-0" />
              <span>
                {summary.pendingSkus} SKU{summary.pendingSkus > 1 ? 's require' : ' requires'} cost & packaging configuration for accurate profitability.
              </span>
            </div>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => setStatusFilter('pending')}
              className="text-xs font-bold text-amber-600 hover:text-amber-700 hover:bg-amber-500/20 h-7 px-3 rounded-full w-fit"
            >
              Show Pending Only →
            </Button>
          </div>
        )}

        {/* 2. Controls Bar: Search & Status Filters */}
        <div className="p-4 sm:p-6 pb-2 flex flex-col sm:flex-row items-center justify-between gap-3 border-b border-border">
          {/* Status filter tabs */}
          <div className="flex items-center gap-1 p-1 rounded-full bg-muted w-full sm:w-auto">
            <button
              onClick={() => setStatusFilter('all')}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-bold transition-all flex-1 sm:flex-none',
                statusFilter === 'all'
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              All ({summary.totalSkus})
            </button>
            <button
              onClick={() => setStatusFilter('configured')}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-bold transition-all flex-1 sm:flex-none',
                statusFilter === 'configured'
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Configured ({summary.configuredSkus})
            </button>
            <button
              onClick={() => setStatusFilter('pending')}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-bold transition-all flex-1 sm:flex-none',
                statusFilter === 'pending'
                  ? 'bg-foreground text-background shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              Cost Pending ({summary.pendingSkus})
            </button>
          </div>

          {/* Search box */}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search SKU or product..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="h-9 w-full pl-9 pr-4 rounded-full bg-card border border-border text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:border-primary transition-colors"
            />
          </div>
        </div>

        {/* 3. SKU Master Table */}
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border bg-muted/50 text-muted-foreground font-bold uppercase text-[11px] tracking-wider">
                  <th className="text-left py-3.5 px-4 font-bold">SKU</th>
                  <th className="text-left py-3.5 px-4 font-bold min-w-[220px]">Product</th>
                  <th className="text-right py-3.5 px-4 font-bold">Cost Price</th>
                  <th className="text-right py-3.5 px-4 font-bold">Packaging</th>
                  <th className="text-center py-3.5 px-4 font-bold">Orders</th>
                  <th className="text-center py-3.5 px-4 font-bold">Status</th>
                  <th className="text-right py-3.5 px-4 font-bold">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border font-medium">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground text-xs">
                      <div className="flex items-center justify-center gap-2">
                        <RotateCcw className="h-4 w-4 animate-spin text-primary" />
                        <span>Loading SKU master records...</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredSkus.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-12 text-center text-muted-foreground text-xs">
                      No SKUs matching the current filter.
                    </td>
                  </tr>
                ) : (
                  filteredSkus.map((item) => {
                    const isConfigured = item.costStatus === 'configured';
                    return (
                      <tr
                        key={item.id}
                        className={cn(
                          'hover:bg-muted/50 transition-colors',
                          !isConfigured && 'bg-amber-500/[0.02]'
                        )}
                      >
                        <td className="py-3 px-4 font-mono font-bold text-primary">
                          {item.sku}
                        </td>
                        <td
                          className="py-3 px-4 text-foreground truncate max-w-[260px]"
                          title={item.productName || item.sku}
                        >
                          {item.productName || <span className="text-muted-foreground italic">No name provided</span>}
                        </td>
                        <td className="py-3 px-4 text-right font-black">
                          {isConfigured ? (
                            <span className="text-foreground">{formatINRWithDecimals(item.costPrice)}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-black">
                          {isConfigured ? (
                            <span className="text-foreground">{formatINRWithDecimals(item.packagingCost)}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center font-bold text-foreground">
                          {item.totalOrders > 0 ? (
                            <Badge
                              variant="outline"
                              className="rounded-full text-[10px] font-bold border px-2.5 py-0.5 border-border bg-muted/50 text-foreground"
                            >
                              {item.totalOrders} units
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-center">
                          {isConfigured ? (
                            <Badge
                              variant="outline"
                              className="rounded-full text-[10px] font-bold border px-2.5 py-0.5 bg-emerald-500/10 text-emerald-600 border-emerald-500/30"
                            >
                              Configured
                            </Badge>
                          ) : (
                            <Badge
                              variant="outline"
                              className="rounded-full text-[10px] font-bold border px-2.5 py-0.5 bg-amber-500/10 text-amber-600 border-amber-500/30"
                            >
                              Cost Pending
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button
                            onClick={() => handleOpenModal(item)}
                            size="sm"
                            variant="outline"
                            className={cn(
                              'h-7 px-3 rounded-full text-xs font-bold transition-all',
                              isConfigured
                                ? 'bg-card border-border text-foreground hover:text-foreground hover:bg-muted'
                                : 'bg-amber-500/20 border-amber-500/40 text-amber-600 hover:bg-amber-500/30'
                            )}
                          >
                            {isConfigured ? (
                              <>
                                <Edit3 className="h-3 w-3 mr-1" />
                                Edit
                              </>
                            ) : (
                              <>
                                <PlusCircle className="h-3 w-3 mr-1" />
                                Set Cost
                              </>
                            )}
                          </Button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
          </div>
        </div>
      </Card>

      {/* 4. Set / Edit Cost Dialog Modal */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="bg-card border-border text-foreground sm:max-w-[480px] rounded-[1.5rem] shadow-xl">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold flex items-center gap-2 text-foreground">
              <Coins className="h-5 w-5 text-amber-600" />
              <span>
                {activeItem?.costStatus === 'configured' ? 'Edit SKU Cost' : 'Set SKU Cost'}
              </span>
            </DialogTitle>
            <p className="text-xs text-muted-foreground font-medium">
              Configured costs are permanently saved for this account and automatically applied to past and future reconciliations.
            </p>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {/* SKU (Read-Only) */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1">
                SKU (Identifier)
              </label>
              <Input
                readOnly
                value={activeItem?.sku || ''}
                className="rounded-full bg-muted/50 border-border text-primary font-mono font-bold text-xs h-10 cursor-not-allowed"
              />
            </div>

            {/* Product Name (Editable) */}
            <div>
              <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                Product Name
              </label>
              <Input
                placeholder="Product description..."
                value={modalProductName}
                onChange={(e) => setModalProductName(e.target.value)}
                className="rounded-full bg-card border-border text-foreground text-xs h-10"
              />
            </div>

            {/* Cost Price & Packaging Grid */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                  Cost Price (₹) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs text-muted-foreground font-bold">₹</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={modalCostPrice}
                    onChange={(e) => setModalCostPrice(e.target.value)}
                    className="rounded-full bg-card border-border text-foreground pl-7 text-xs h-10 font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block mb-1.5">
                  Packaging Cost (₹) <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-2.5 text-xs text-muted-foreground font-bold">₹</span>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    placeholder="0.00"
                    value={modalPackagingCost}
                    onChange={(e) => setModalPackagingCost(e.target.value)}
                    className="rounded-full bg-card border-border text-foreground pl-7 text-xs h-10 font-bold"
                  />
                </div>
              </div>
            </div>

            {/* Validation Error Message */}
            {validationError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 text-xs font-semibold flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-rose-600 flex-shrink-0" />
                <span>{validationError}</span>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsModalOpen(false)}
              className="bg-card border-border text-foreground h-9 px-4 rounded-full hover:bg-muted"
            >
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={isSaving}
              onClick={handleSaveCost}
              className="font-bold h-9 px-5 rounded-full"
            >
              {isSaving ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  Saving & Recalculating...
                </>
              ) : (
                'Save Cost'
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

