'use client';

import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';
import { formatINR } from '@/lib/format';
import { Card, CardContent } from '@/components/ui/card';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from '@/components/ui/dropdown-menu';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { apiFetch } from '@/lib/apiFetch';
import { resolveActiveAccount } from '@/lib/account';
import {
  Package,
  Boxes,
  Layers,
  Search,
  RefreshCw,
  Plus,
  SlidersHorizontal,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  History,
  TrendingUp,
  MapPin,
  Clock,
  ArrowUpDown,
  Tag,
  ShieldCheck,
  Building2,
  MoreVertical,
  Edit,
  Trash2,
  PackagePlus,
  Loader2,
} from 'lucide-react';
import { AddStockModal } from './components/add-stock-modal';
import { EditStockModal } from './components/edit-stock-modal';
import { AdjustStockModal } from './components/adjust-stock-modal';
import { StockMovementHistory } from './components/stock-movement-history';
import { InventoryItem, InventoryKpis } from '@/lib/inventory/inventory-service';

export default function InventoryPage() {
  const { toast } = useToast();
  const [isMounted, setIsMounted] = useState(false);
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [activeAccountName, setActiveAccountName] = useState<string>('Rehanza');

  // Core Data State
  const [summary, setSummary] = useState<InventoryKpis>({
    totalInventoryValue: 0,
    totalUnits: 0,
    lowStockCount: 0,
    outOfStockCount: 0,
    reservedStockCount: 0,
    totalSkus: 0,
  });
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [vendors, setVendors] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);

  // Navigation Tabs: 'inventory' | 'movements'
  const [activeTab, setActiveTab] = useState<'inventory' | 'movements'>('inventory');

  // Filter & Search State
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'Healthy' | 'Low Stock' | 'Out of Stock'>('all');
  const [sortBy, setSortBy] = useState<'sku' | 'name' | 'available' | 'value'>('value');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');

  // Modals
  const [isAddStockOpen, setIsAddStockOpen] = useState(false);
  const [isEditStockOpen, setIsEditStockOpen] = useState(false);
  const [isAdjustStockOpen, setIsAdjustStockOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);

  // Delete State
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<InventoryItem | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  // 1. Account Resolution & Reactive Listeners
  useEffect(() => {
    setIsMounted(true);

    async function initAccount() {
      const acc = await resolveActiveAccount();
      if (acc?.id) {
        setActiveAccountId(acc.id);
        setActiveAccountName(acc.name || 'Rehanza');
      }
    }
    initAccount();

    const handleAccountChange = (e: any) => {
      const freshId = e?.detail?.id || sessionStorage.getItem('active_account');
      const freshName = e?.detail?.name || sessionStorage.getItem('active_account_name') || 'Rehanza';
      if (freshId) {
        setActiveAccountId(freshId);
        setActiveAccountName(freshName);
      }
    };

    window.addEventListener('active-account-changed', handleAccountChange);
    return () => window.removeEventListener('active-account-changed', handleAccountChange);
  }, []);

  // 2. Fetch Full Inventory Dataset
  const fetchInventory = useCallback(async () => {
    if (!activeAccountId) return;
    setLoading(true);
    try {
      const res = await apiFetch('/api/inventory');
      const json = await res.json();

      if (res.ok && json.success) {
        setSummary(json.summary);
        setItems(json.items || []);
        setCategories(json.categories || []);
        setVendors(json.vendors || []);
      } else {
        throw new Error(json.message || 'Failed to fetch inventory');
      }
    } catch (err: any) {
      console.error('Fetch inventory error:', err);
      toast({
        title: 'Error',
        description: err.message || 'Failed to load inventory dataset.',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }, [activeAccountId, toast]);

  useEffect(() => {
    if (activeAccountId) {
      fetchInventory();
    }
  }, [activeAccountId, fetchInventory]);

  // 3. Filtered and Sorted Items
  const filteredItems = useMemo(() => {
    let result = [...items];

    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      result = result.filter(
        (i) => i.mainSku.toLowerCase().includes(q) || i.productName.toLowerCase().includes(q)
      );
    }

    if (selectedCategory !== 'all') {
      result = result.filter((i) => i.category === selectedCategory);
    }

    if (statusFilter !== 'all') {
      result = result.filter((i) => i.status === statusFilter);
    }

    result.sort((a, b) => {
      let valA: any;
      let valB: any;

      switch (sortBy) {
        case 'sku':
          valA = a.mainSku.toLowerCase();
          valB = b.mainSku.toLowerCase();
          break;
        case 'name':
          valA = a.productName.toLowerCase();
          valB = b.productName.toLowerCase();
          break;
        case 'available':
          valA = a.availableQuantity;
          valB = b.availableQuantity;
          break;
        case 'value':
        default:
          valA = a.inventoryValue;
          valB = b.inventoryValue;
          break;
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
      return 0;
    });

    return result;
  }, [items, searchTerm, selectedCategory, statusFilter, sortBy, sortOrder]);

  const handleOpenAddStock = (item: InventoryItem) => {
    setSelectedItem(item);
    setIsAddStockOpen(true);
  };

  const handleOpenEditStock = (item: InventoryItem) => {
    setSelectedItem(item);
    setIsEditStockOpen(true);
  };

  const handleOpenAdjustStock = (item: InventoryItem) => {
    setSelectedItem(item);
    setIsAdjustStockOpen(true);
  };

  const handlePromptDelete = (item: InventoryItem) => {
    setItemToDelete(item);
    setIsDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    setIsDeleting(true);
    try {
      const res = await apiFetch('/api/inventory/stock', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mainSku: itemToDelete.mainSku }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Failed to delete inventory record');
      }

      toast({
        title: 'Record Deleted',
        description: `Inventory record for ${itemToDelete.mainSku} was successfully removed.`,
      });

      setIsDeleteDialogOpen(false);
      setItemToDelete(null);
      await fetchInventory();
    } catch (err: any) {
      toast({
        title: 'Delete Failed',
        description: err.message || 'Could not delete inventory record.',
        variant: 'destructive',
      });
    } finally {
      setIsDeleting(false);
    }
  };

  const getStatusBadge = (status: 'Healthy' | 'Low Stock' | 'Out of Stock') => {
    switch (status) {
      case 'Healthy':
        return (
          <Badge className="rounded-full bg-emerald-500/10 text-emerald-600 border-emerald-500/20 text-[11px] font-bold flex items-center gap-1">
            <CheckCircle2 className="h-3 w-3" /> Healthy
          </Badge>
        );
      case 'Low Stock':
        return (
          <Badge className="rounded-full bg-amber-500/10 text-amber-600 border-amber-500/20 text-[11px] font-bold flex items-center gap-1">
            <AlertTriangle className="h-3 w-3" /> Low Stock
          </Badge>
        );
      case 'Out of Stock':
      default:
        return (
          <Badge className="rounded-full bg-rose-500/10 text-rose-600 border-rose-500/20 text-[11px] font-bold flex items-center gap-1">
            <XCircle className="h-3 w-3" /> Out of Stock
          </Badge>
        );
    }
  };

  const getStockCountBadge = (item: InventoryItem) => {
    if (item.availableQuantity === 0) {
      return (
        <span className="font-mono font-bold text-rose-600 px-2 py-0.5 rounded-full bg-rose-500/10 border border-rose-500/20">
          0
        </span>
      );
    }
    if (item.availableQuantity <= item.reorderLevel) {
      return (
        <span className="font-mono font-bold text-amber-600 px-2 py-0.5 rounded-full bg-amber-500/10 border border-amber-500/20">
          {item.availableQuantity}
        </span>
      );
    }
    return (
      <span className="font-mono font-bold text-emerald-600 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20">
        {item.availableQuantity}
      </span>
    );
  };

  if (!isMounted) return null;

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6 space-y-6 max-w-[1600px] mx-auto">
      {/* 1. Header Section */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Inventory Management
            </h1>
            <Badge variant="outline" className="rounded-full bg-card text-muted-foreground border-border text-xs font-semibold">
              {activeAccountName}
            </Badge>
          </div>
                  </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Main Tabs Switcher */}
          <div className="inline-flex rounded-full p-1 bg-muted">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveTab('inventory')}
              className={`h-9 px-3.5 text-xs font-bold rounded-full transition-all ${
                activeTab === 'inventory'
                  ? 'bg-[#111111] !text-white shadow-sm hover:bg-[#111111] hover:!text-white'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card'
              }`}
            >
              <Boxes className="h-3.5 w-3.5 mr-1.5" />
              SKU Stock ({summary.totalSkus})
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setActiveTab('movements')}
              className={`h-9 px-3.5 text-xs font-bold rounded-full transition-all ${
                activeTab === 'movements'
                  ? 'bg-[#111111] !text-white shadow-sm hover:bg-[#111111] hover:!text-white'
                  : 'text-muted-foreground hover:text-foreground hover:bg-card'
              }`}
            >
              <History className="h-3.5 w-3.5 mr-1.5" />
              Movement History
            </Button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={fetchInventory}
            disabled={loading}
            className="h-10 rounded-full border-border bg-card text-foreground hover:text-foreground hover:bg-muted"
          >
            <RefreshCw className={`h-4 w-4 mr-2 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </div>

      {/* 2. Premium 5 KPI Section */}
      <div className="crm-kpi-grid grid grid-cols-2 lg:grid-cols-5 gap-2 sm:gap-4">
        {/* KPI 1: Total Inventory Value */}
        <Card className="finexy-card-black overflow-hidden relative group col-span-2 lg:col-span-1">
          <CardContent className="p-3 sm:p-5">
            <div className="flex justify-between items-start gap-1 sm:gap-2">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-black uppercase tracking-normal sm:tracking-[0.14em] finexy-sub">
                  Total Inventory Value
                </span>
                <div className="text-2xl font-black tracking-tight text-white font-headline">
                  {loading ? (
                    <Skeleton className="h-8 w-28 bg-white/20" />
                  ) : (
                    formatINR(summary.totalInventoryValue)
                  )}
                </div>
              </div>
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                <TrendingUp className="h-5 w-5" />
              </div>
            </div>
            <p className="text-[11px] finexy-sub mt-2 flex items-center gap-1">
              Available Units × Cost Price
            </p>
          </CardContent>
        </Card>

        {/* KPI 2: Total Units */}
        <Card className="finexy-card-orange overflow-hidden relative group">
          <CardContent className="p-3 sm:p-5">
            <div className="flex justify-between items-start gap-1 sm:gap-2">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-black uppercase tracking-normal sm:tracking-[0.14em] finexy-sub">
                  Total Units
                </span>
                <div className="text-2xl font-black tracking-tight text-white font-headline">
                  {loading ? (
                    <Skeleton className="h-8 w-20 bg-white/20" />
                  ) : (
                    summary.totalUnits.toLocaleString()
                  )}
                </div>
              </div>
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-white">
                <Boxes className="h-5 w-5" />
              </div>
            </div>
            <p className="text-[11px] finexy-sub mt-2 flex items-center gap-1">
              Sum of all available stock
            </p>
          </CardContent>
        </Card>

        {/* KPI 3: Low Stock */}
        <Card className="overflow-hidden relative group">
          <CardContent className="p-3 sm:p-5">
            <div className="flex justify-between items-start gap-1 sm:gap-2">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-black uppercase tracking-normal sm:tracking-[0.14em] text-amber-600">
                  Low Stock
                </span>
                <div className="text-2xl font-black tracking-tight text-amber-600 font-headline">
                  {loading ? (
                    <Skeleton className="h-8 w-16 bg-muted" />
                  ) : (
                    summary.lowStockCount
                  )}
                </div>
              </div>
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/10 text-amber-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
              Stock ≤ Reorder Level (&gt; 0)
            </p>
          </CardContent>
        </Card>

        {/* KPI 4: Out of Stock */}
        <Card className="overflow-hidden relative group">
          <CardContent className="p-3 sm:p-5">
            <div className="flex justify-between items-start gap-1 sm:gap-2">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-black uppercase tracking-normal sm:tracking-[0.14em] text-rose-600">
                  Out of Stock
                </span>
                <div className="text-2xl font-black tracking-tight text-rose-600 font-headline">
                  {loading ? (
                    <Skeleton className="h-8 w-16 bg-muted" />
                  ) : (
                    summary.outOfStockCount
                  )}
                </div>
              </div>
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-rose-500/10 text-rose-600">
                <XCircle className="h-5 w-5" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
              Available Quantity = 0
            </p>
          </CardContent>
        </Card>

        {/* KPI 5: Reserved Stock */}
        <Card className="overflow-hidden relative group">
          <CardContent className="p-3 sm:p-5">
            <div className="flex justify-between items-start gap-1 sm:gap-2">
              <div className="space-y-1 min-w-0">
                <span className="text-[11px] font-black uppercase tracking-normal sm:tracking-[0.14em] text-primary">
                  Reserved Stock
                </span>
                <div className="text-2xl font-black tracking-tight text-primary font-headline">
                  {loading ? (
                    <Skeleton className="h-8 w-16 bg-muted" />
                  ) : (
                    summary.reservedStockCount.toLocaleString()
                  )}
                </div>
              </div>
              <div className="flex h-7 w-7 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                <Layers className="h-5 w-5" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2 flex items-center gap-1">
              Committed to active orders
            </p>
          </CardContent>
        </Card>
      </div>

      {/* 3. Main Body */}
      {activeTab === 'inventory' ? (
        <div className="space-y-4">
          {/* Filter / Search Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-[1.5rem] bg-card border border-border shadow-sm">
            <div className="flex flex-1 flex-wrap items-center gap-3">
              {/* Search */}
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search by Main SKU, Product..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 h-10 rounded-full bg-card border-border text-foreground text-xs"
                />
              </div>

              {/* Category Filter */}
              <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                <SelectTrigger className="w-40 h-10 rounded-full bg-card border-border text-foreground text-xs">
                  <SelectValue placeholder="All Categories" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border text-foreground text-xs rounded-[1.25rem] shadow-xl">
                  <SelectItem value="all">All Categories</SelectItem>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Status Filter Buttons */}
              <div className="inline-flex flex-wrap rounded-full p-1 bg-muted">
                <button
                  type="button"
                  onClick={() => setStatusFilter('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-all ${
                    statusFilter === 'all'
                      ? 'bg-[#111111] !text-white shadow-sm hover:bg-[#111111] hover:!text-white'
                      : 'text-muted-foreground hover:text-foreground hover:bg-card'
                  }`}
                >
                  All ({items.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('Healthy')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-all ${
                    statusFilter === 'Healthy'
                      ? 'bg-[#111111] !text-white shadow-sm hover:bg-[#111111] hover:!text-white'
                      : 'text-muted-foreground hover:text-foreground hover:bg-card'
                  }`}
                >
                  Healthy
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('Low Stock')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-all ${
                    statusFilter === 'Low Stock'
                      ? 'bg-[#111111] !text-white shadow-sm hover:bg-[#111111] hover:!text-white'
                      : 'text-muted-foreground hover:text-foreground hover:bg-card'
                  }`}
                >
                  Low Stock ({summary.lowStockCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusFilter('Out of Stock')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-full transition-all ${
                    statusFilter === 'Out of Stock'
                      ? 'bg-[#111111] !text-white shadow-sm hover:bg-[#111111] hover:!text-white'
                      : 'text-muted-foreground hover:text-foreground hover:bg-card'
                  }`}
                >
                  Out of Stock ({summary.outOfStockCount})
                </button>
              </div>
            </div>

            {/* Sorting Dropdown */}
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground hidden lg:inline">Sort:</span>
              <Select value={sortBy} onValueChange={(val: any) => setSortBy(val)}>
                <SelectTrigger className="w-36 h-10 rounded-full bg-card border-border text-foreground text-xs">
                  <SelectValue placeholder="Sort by" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border text-foreground text-xs rounded-[1.25rem] shadow-xl">
                  <SelectItem value="value">Stock Value</SelectItem>
                  <SelectItem value="available">Available Units</SelectItem>
                  <SelectItem value="sku">Main SKU</SelectItem>
                  <SelectItem value="name">Product Name</SelectItem>
                </SelectContent>
              </Select>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                className="h-10 w-10 p-0 rounded-full text-muted-foreground hover:text-foreground border border-border bg-card hover:bg-muted"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Main Inventory Table */}
          <Card className="overflow-hidden">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader className="bg-muted/50">
                    <TableRow className="border-b border-border hover:bg-transparent">
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider pl-6">
                        Main SKU
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                        Product
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
                        Category
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-right">
                        Cost Price
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-center">
                        Available
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-center">
                        Reserved
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-center">
                        Total Stock
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-right">
                        Inventory Value
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-center">
                        Reorder
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider text-center">
                        Status
                      </TableHead>
                      <TableHead className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider pr-6 text-right">
                        Actions
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {loading ? (
                      Array.from({ length: 6 }).map((_, i) => (
                        <TableRow key={i} className="border-b border-border">
                          <TableCell colSpan={11} className="py-4">
                            <Skeleton className="h-8 w-full bg-muted rounded-lg" />
                          </TableCell>
                        </TableRow>
                      ))
                    ) : filteredItems.length > 0 ? (
                      filteredItems.map((item) => (
                        <TableRow
                          key={item.id}
                          className="border-b border-border hover:bg-muted/50 transition-colors group"
                        >
                          {/* Main SKU */}
                          <TableCell className="pl-6 py-4 font-mono font-bold text-xs whitespace-nowrap">
                            <span className="text-primary bg-primary/10 border border-primary/20 px-2.5 py-1 rounded-full inline-block">
                              {item.mainSku}
                            </span>
                          </TableCell>

                          {/* Product Name */}
                          <TableCell className="py-4">
                            <div className="space-y-0.5 max-w-xs">
                              <p className="text-xs font-semibold text-foreground line-clamp-1">
                                {item.productName}
                              </p>
                              <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                                <MapPin className="h-3 w-3" /> {item.location}
                              </p>
                            </div>
                          </TableCell>

                          {/* Category */}
                          <TableCell className="py-4 whitespace-nowrap">
                            <Badge variant="outline" className="rounded-full text-[11px] bg-card text-muted-foreground border-border">
                              {item.category || 'General'}
                            </Badge>
                          </TableCell>

                          {/* Cost Price */}
                          <TableCell className="py-4 text-right font-mono text-xs whitespace-nowrap">
                            {item.costPrice > 0 ? (
                              <span className="text-foreground font-semibold">
                                {formatINR(item.costPrice)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground italic text-[11px]">(Not set)</span>
                            )}
                          </TableCell>

                          {/* Available Quantity */}
                          <TableCell className="py-4 text-center whitespace-nowrap">
                            {getStockCountBadge(item)}
                          </TableCell>

                          {/* Reserved Quantity */}
                          <TableCell className="py-4 text-center font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {item.reservedQuantity > 0 ? (
                              <span className="text-primary font-bold">{item.reservedQuantity}</span>
                            ) : (
                              '0'
                            )}
                          </TableCell>

                          {/* Total Quantity */}
                          <TableCell className="py-4 text-center font-mono text-xs font-bold text-foreground whitespace-nowrap">
                            {item.totalQuantity}
                          </TableCell>

                          {/* Inventory Value */}
                          <TableCell className="py-4 text-right font-mono font-bold text-xs whitespace-nowrap">
                            {item.inventoryValue > 0 ? (
                              <span className="text-emerald-600">
                                {formatINR(item.inventoryValue)}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">₹0.00</span>
                            )}
                          </TableCell>

                          {/* Reorder Level */}
                          <TableCell className="py-4 text-center font-mono text-xs text-muted-foreground whitespace-nowrap">
                            {item.reorderLevel}
                          </TableCell>

                          {/* Status */}
                          <TableCell className="py-4 text-center whitespace-nowrap">
                            {getStatusBadge(item.status)}
                          </TableCell>

                          {/* Actions */}
                          <TableCell className="pr-6 py-4 text-right whitespace-nowrap">
                            <div className="flex items-center justify-end gap-1.5">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => handleOpenAddStock(item)}
                                className="h-8 px-3 rounded-full text-xs font-bold border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20 hover:text-emerald-600"
                              >
                                <Plus className="h-3 w-3 mr-1" /> Add
                              </Button>

                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-8 w-8 p-0 rounded-full border-border bg-card text-muted-foreground hover:text-foreground hover:bg-muted"
                                  >
                                    <MoreVertical className="h-4 w-4" />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent
                                  align="end"
                                  className="bg-card border-border text-foreground shadow-xl rounded-[1.25rem] w-48"
                                >
                                  <DropdownMenuItem
                                    onClick={() => handleOpenAddStock(item)}
                                    className="cursor-pointer hover:bg-muted focus:bg-muted/50 text-xs font-medium"
                                  >
                                    <PackagePlus className="h-3.5 w-3.5 mr-2 text-emerald-600" />
                                    Add Stock
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleOpenEditStock(item)}
                                    className="cursor-pointer hover:bg-muted focus:bg-muted/50 text-xs font-medium"
                                  >
                                    <Edit className="h-3.5 w-3.5 mr-2 text-primary" />
                                    Edit / Update Stock
                                  </DropdownMenuItem>
                                  <DropdownMenuItem
                                    onClick={() => handleOpenAdjustStock(item)}
                                    className="cursor-pointer hover:bg-muted focus:bg-muted/50 text-xs font-medium"
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5 mr-2 text-amber-600" />
                                    Adjust Stock
                                  </DropdownMenuItem>
                                  <DropdownMenuSeparator className="bg-muted/50" />
                                  <DropdownMenuItem
                                    onClick={() => handlePromptDelete(item)}
                                    className="cursor-pointer text-rose-600 hover:text-rose-600 hover:bg-rose-500/10 focus:bg-rose-500/10 focus:text-rose-600 text-xs font-medium"
                                  >
                                    <Trash2 className="h-3.5 w-3.5 mr-2" />
                                    Delete Record
                                  </DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={11} className="py-20 text-center text-muted-foreground">
                          <Package className="h-12 w-12 mx-auto mb-3 text-muted-foreground" />
                          <p className="text-base font-bold text-foreground">
                            {searchTerm ? 'No matching products found' : 'No inventory records found'}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {searchTerm
                              ? 'Try adjusting your search query or status filter.'
                              : 'Products added to the Products master will appear here automatically.'}
                          </p>
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : (
        /* Movement History Tab */
        <StockMovementHistory />
      )}

      {/* 4. Modals */}
      <AddStockModal
        isOpen={isAddStockOpen}
        onClose={() => setIsAddStockOpen(false)}
        item={selectedItem}
        vendors={vendors}
        onSuccess={fetchInventory}
      />

      <EditStockModal
        isOpen={isEditStockOpen}
        onClose={() => setIsEditStockOpen(false)}
        item={selectedItem}
        onSuccess={fetchInventory}
      />

      <AdjustStockModal
        isOpen={isAdjustStockOpen}
        onClose={() => setIsAdjustStockOpen(false)}
        item={selectedItem}
        onSuccess={fetchInventory}
      />

      {/* Delete Confirmation Alert Dialog */}
      <AlertDialog open={isDeleteDialogOpen} onOpenChange={setIsDeleteDialogOpen}>
        <AlertDialogContent className="bg-card border-border rounded-[1.5rem] text-foreground shadow-xl max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-rose-600" />
              Delete Inventory Record?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground space-y-3 pt-2">
              <p>
                Are you sure you want to delete the inventory stock record for{' '}
                <strong className="text-foreground font-mono">{itemToDelete?.mainSku}</strong>?
              </p>
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-600 text-xs space-y-1.5">
                <p className="font-semibold text-amber-600">Scope of Deletion:</p>
                <ul className="list-disc list-inside space-y-0.5 text-[11px] text-amber-600/90">
                  <li>Only this SKU&apos;s stock count and inventory record will be removed.</li>
                  <li>The product catalog entry in Products will <strong>NOT</strong> be deleted.</li>
                  <li>Orders, payments, and marketplace data will <strong>NOT</strong> be affected.</li>
                  <li>In Inventory, this product will safely display with stock = 0.</li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="pt-2">
            <AlertDialogCancel
              disabled={isDeleting}
              className="rounded-full bg-card text-foreground border-border hover:bg-muted hover:text-foreground"
            >
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleConfirmDelete();
              }}
              disabled={isDeleting}
              className="rounded-full bg-rose-600 text-white hover:bg-rose-500 font-bold"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Deleting...
                </>
              ) : (
                'Delete Record'
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}