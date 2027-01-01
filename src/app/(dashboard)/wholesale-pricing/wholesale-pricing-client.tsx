"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';
import { formatINR } from '@/lib/format';
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import * as z from "zod";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Trash2, PlusCircle, Tag, TrendingDown, Search, FilterX, ChevronLeft, ChevronRight, Pencil } from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { resolveActiveAccount } from '@/lib/account';

const formSchema = z.object({
  product_name: z.string().min(1, "Product name is required"),
  min_quantity: z.coerce.number().min(1, "Minimum quantity must be at least 1"),
  wholesale_price: z.coerce.number().positive("Price must be positive"),
  sku: z.string().optional(),
  unit: z.string().optional(),
  gst_rate: z.coerce.number().min(0).max(100).optional(),
});

type WholesaleTier = {
  id: string;
  product_name: string;
  min_quantity: number;
  wholesale_price: number;
  sku?: string | null;
  unit?: string | null;
  gst_rate?: number | null;
  added_by: string;
};

export function WholesalePricingClient() {
  const { toast } = useToast();
  const [isMounted, setIsMounted] = useState(false);
  
  // Account detection state
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);
  const [accountName, setAccountName] = useState('');
  const [editingTier, setEditingTier] = useState<WholesaleTier | null>(null);

  const [tiers, setTiers] = useState<WholesaleTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Search & Filter State
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState('latest');
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRows] = useState(0);
  const pageSize = 10;

  const form = useForm<z.infer<typeof formSchema>>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      product_name: "",
      min_quantity: 1,
      wholesale_price: 0,
    },
  });

  const fetchData = useCallback(async (currentSearch: string, currentSort: string, currentPage: number) => {
    if (!activeAccountId) return;
    setLoading(true);
    try {
      const params = new URLSearchParams({
        search: currentSearch,
        sort: currentSort,
        page: currentPage.toString(),
        pageSize: pageSize.toString()
      });

      const res = await apiFetch(`/api/wholesale?${params.toString()}`);
      const json = await res.json();
      
      if (!res.ok) {
        throw new Error(json.message || 'Failed to fetch wholesale data');
      }
      
      setTiers(json.tiers || []);
      setAccountName(json.accountName || '');
      setTotalPages(json.pagination?.totalPages || 1);
      setTotalRows(json.pagination?.total || 0);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error.message,
      });
    } finally {
      setLoading(false);
    }
  }, [toast, activeAccountId]);

  // Handle Initial Load and Search Debounce
  useEffect(() => {
    setIsMounted(true);
    const id = sessionStorage.getItem("active_account");
    if (id) setActiveAccountId(id);
    else resolveActiveAccount().then((acc) => { if (acc?.id) setActiveAccountId(acc.id); });

    const handleAccountInit = () => {
      const freshId = sessionStorage.getItem("active_account");
      if (freshId) setActiveAccountId(freshId);
    };

    window.addEventListener('active-account-changed', handleAccountInit);
    return () => window.removeEventListener('active-account-changed', handleAccountInit);
  }, []);

  useEffect(() => {
    if (!activeAccountId) return;
    const handler = setTimeout(() => {
      fetchData(searchTerm, sortOrder, page);
    }, 300);

    return () => clearTimeout(handler);
  }, [searchTerm, sortOrder, page, fetchData, activeAccountId]);

  async function onSubmit(values: z.infer<typeof formSchema>) {
    setIsSubmitting(true);
    try {
      const res = await apiFetch('/api/wholesale', {
        method: editingTier ? 'PUT' : 'POST',
        body: JSON.stringify(editingTier ? { ...values, id: editingTier.id } : values),
      });

      const json = await res.json();

      if (!res.ok) {
        throw new Error(json.message || 'Failed to create tier');
      }

      toast({
        title: 'Success',
        description: editingTier ? 'Wholesale pricing tier updated successfully.' : 'Wholesale pricing tier added successfully.',
      });
      
      form.reset({ product_name: "", min_quantity: 1, wholesale_price: 0, sku: "", unit: "units", gst_rate: 0 });
      setEditingTier(null);
      fetchData(searchTerm, sortOrder, 1);
      setPage(1);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error.message,
      });
    } finally {
      setIsSubmitting(false);
    }
  }

  async function onDelete(id: string) {
    try {
      const res = await apiFetch(`/api/wholesale?id=${id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      
      if (!res.ok) {
        throw new Error(json.message || 'Failed to delete tier');
      }
      
      toast({
        title: 'Success',
        description: 'Pricing tier removed successfully.',
      });
      const nextPage = tiers.length <= 1 && page > 1 ? page - 1 : page;
      setPage(nextPage);
      fetchData(searchTerm, sortOrder, nextPage);
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error',
        description: error.message,
      });
    }
  }

  const resetFilters = () => {
    setSearchTerm('');
    setSortOrder('latest');
    setPage(1);
  };

  if (!isMounted) {
    return (
      <div className="space-y-6 p-4 sm:p-6">
        <Skeleton className="h-10 w-1/4" />
        <div className="space-y-8">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-96 w-full" />
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">Wholesale Pricing</h1>
        <p className="text-sm text-muted-foreground">{accountName ? `Account: ${accountName === "Rehanza" ? "Rehanza Shop" : accountName} · ` : ""}Unit price in ₹ · GST treatment is not stored here.</p>
              </div>

      <div className="flex flex-col gap-6">
        {/* Add New Tier Form Section */}
        <Card className="w-full overflow-hidden">
          <CardHeader className="p-5 pb-2 sm:p-6 sm:pb-2">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10">
                <PlusCircle className="h-5 w-5 text-primary" />
              </div>
              <CardTitle className="text-base font-semibold">{editingTier ? "Edit Item" : "Add Item"}</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-4 sm:p-6 sm:pt-4">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <FormField
                    control={form.control}
                    name="product_name"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground ml-1">Product Name</FormLabel>
                        <FormControl>
                          <Input 
                            placeholder="e.g. Bulk Cotton T-Shirts" 
                            className="text-sm font-medium" 
                            {...field} 
                          />
                        </FormControl>
                        <FormMessage className="text-[10px] font-bold" />
                      </FormItem>
                    )}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="min_quantity"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground ml-1">Min. Quantity</FormLabel>
                          <FormControl>
                            <Input 
                              type="number" 
                              className="text-sm font-medium" 
                              {...field} 
                            />
                          </FormControl>
                          <FormMessage className="text-[10px] font-bold" />
                        </FormItem>
                      )}
                    />
                    <FormField
                      control={form.control}
                      name="wholesale_price"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground ml-1">Unit Price (₹)</FormLabel>
                          <FormControl>
                            <Input 
                              type="number" 
                              step="0.01" 
                              className="text-sm font-medium" 
                              {...field} 
                            />
                          </FormControl>
                          <FormMessage className="text-[10px] font-bold" />
                        </FormItem>
                      )}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {([["sku","SKU","e.g. SLBT-V1-P1","text"],["unit","Unit","units / kg","text"],["gst_rate","GST Rate (%)","0","number"]] as const).map(([name,label,ph,type]) => (
                    <FormField key={name} control={form.control} name={name} render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-[10px] font-bold uppercase tracking-[0.2em] text-muted-foreground ml-1">{label}</FormLabel>
                        <FormControl><Input type={type} placeholder={ph} className="text-sm font-medium" {...field} /></FormControl>
                        <FormMessage className="text-[10px] font-bold" />
                      </FormItem>
                    )} />
                  ))}
                </div>
                <div className="flex justify-end">
                  <Button 
                    type="submit" 
                    disabled={isSubmitting}
                    className="w-full px-8 font-semibold md:w-auto"
                  >
                    {isSubmitting ? "Processing..." : editingTier ? "Save Pricing Tier" : "Add Pricing Tier"}
                  </Button>
                </div>
              </form>
            </Form>
          </CardContent>
        </Card>

        {/* Wholesale Tiers Registry Section */}
        <Card className="w-full overflow-hidden">
          <CardHeader className="flex flex-col justify-between gap-4 p-5 pb-4 sm:p-6 sm:pb-4 md:flex-row md:items-center">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/10">
                <Tag className="h-5 w-5 text-primary" />
              </div>
              <CardTitle className="text-base font-semibold">Pricing Tiers</CardTitle>
            </div>

            {/* Filter Bar */}
            <div className="flex flex-col sm:flex-row items-center gap-3">
              <div className="relative w-full sm:w-64">
                <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input 
                  placeholder="Search products..." 
                  className="pl-11 text-xs font-medium"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                />
              </div>
              <Select value={sortOrder} onValueChange={(v) => { setSortOrder(v); setPage(1); }}>
                <SelectTrigger className="h-11 w-full rounded-full border-input bg-card text-xs font-semibold uppercase sm:w-40">
                  <SelectValue placeholder="Sort By" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="latest" className="text-xs uppercase font-bold">Latest</SelectItem>
                  <SelectItem value="price_asc" className="text-xs uppercase font-bold">Price (Low)</SelectItem>
                  <SelectItem value="price_desc" className="text-xs uppercase font-bold">Price (High)</SelectItem>
                  <SelectItem value="qty_desc" className="text-xs uppercase font-bold">Qty (High)</SelectItem>
                </SelectContent>
              </Select>
              <Button variant="ghost" size="icon" onClick={resetFilters} className="h-10 w-10 hover:bg-destructive/10 hover:text-destructive">
                <FilterX className="h-4 w-4" />
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-5 pt-0 sm:p-6 sm:pt-0">
            <div className="overflow-hidden rounded-[1.25rem] border border-border bg-card">
              <Table>
                <TableHeader className="bg-muted/50">
                  <TableRow className="border-border hover:bg-transparent">
                    <TableHead className="font-bold text-[10px] uppercase tracking-[0.2em] px-6 h-14 text-muted-foreground">Product Name</TableHead>
                    <TableHead className="text-center font-bold text-[10px] uppercase tracking-[0.2em] h-14 text-muted-foreground">Min Qty</TableHead>
                    <TableHead className="text-right font-bold text-[10px] uppercase tracking-[0.2em] h-14 text-muted-foreground">Wholesale Price</TableHead>
                    <TableHead className="font-bold text-[10px] uppercase tracking-[0.2em] h-14 text-muted-foreground">Added By</TableHead>
                    <TableHead className="text-right w-[100px] px-6 h-14 text-muted-foreground">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <TableRow key={i} className="border-border">
                        <TableCell colSpan={5} className="px-6 py-6"><Skeleton className="h-10 w-full rounded-full" /></TableCell>
                      </TableRow>
                    ))
                  ) : tiers.length > 0 ? (
                    tiers.map((tier) => (
                      <TableRow key={tier.id} className="border-border transition-colors hover:bg-muted/50">
                        <TableCell className="font-bold text-sm px-6 py-5 text-foreground">{tier.product_name}</TableCell>
                        <TableCell className="text-center py-5">
                          <span className="px-3 py-1 rounded-full bg-primary/10 text-primary text-[10px] font-black uppercase tracking-tighter">
                            {tier.min_quantity}+ {tier.unit || 'units'}{tier.sku ? ` · ${tier.sku}` : ''}{Number(tier.gst_rate) > 0 ? ` · GST ${tier.gst_rate}%` : ''}
                          </span>
                        </TableCell>
                        <TableCell className="text-right py-5">
                          <span className="text-lg font-black text-emerald-600">
                            {formatINR(tier.wholesale_price)}
                          </span>
                        </TableCell>
                        <TableCell className="py-5">
                          <div className="flex items-center gap-2">
                            <div className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-[10px] font-black text-muted-foreground">
                              {(tier.added_by || "S").charAt(0).toUpperCase()}
                            </div>
                            <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{tier.added_by || "System"}</span>
                          </div>
                        </TableCell>
                        <TableCell className="text-right px-6 py-5">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              setEditingTier(tier);
                              form.reset({
                                product_name: tier.product_name,
                                min_quantity: tier.min_quantity,
                                wholesale_price: tier.wholesale_price, sku: tier.sku || '', unit: tier.unit || 'units', gst_rate: Number(tier.gst_rate) || 0,
                              });
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            className="h-9 w-9 text-muted-foreground transition-colors hover:bg-primary/10 hover:text-primary"
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button 
                            variant="ghost" 
                            size="icon" 
                            onClick={() => onDelete(tier.id)} 
                            className="h-9 w-9 text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={5} className="h-64 text-center px-6">
                        <div className="flex flex-col items-center justify-center gap-4 text-muted-foreground">
                          <div className="rounded-full bg-muted p-4">
                            <TrendingDown className="h-12 w-12" />
                          </div>
                          <div className="space-y-1">
                            <p className="text-sm font-semibold text-foreground">No tiers found</p>
                            <p className="text-xs font-medium">Add your first wholesale price level or try a different search.</p>
                          </div>
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination Controls */}
            {!loading && totalRecords > 0 && (
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-8 px-2">
                <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                  Showing <span className="text-foreground">{(page - 1) * pageSize + 1}</span> to <span className="text-foreground">{Math.min(page * pageSize, totalRecords)}</span> of <span className="text-foreground">{totalRecords}</span> entries
                </p>
                <div className="flex items-center gap-2">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setPage(p => Math.max(1, p - 1))} 
                    disabled={page === 1}
                    className="h-9 px-4 text-[10px] font-semibold uppercase tracking-wide"
                  >
                    <ChevronLeft className="mr-1 h-3 w-3" /> Previous
                  </Button>
                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => {
                      if (totalPages > 5 && (pageNum < page - 1 || pageNum > page + 1) && pageNum !== 1 && pageNum !== totalPages) {
                        if (pageNum === page - 2 || pageNum === page + 2) return <span key={pageNum} className="px-1 opacity-30">...</span>;
                        return null;
                      }
                      return (
                        <Button
                          key={pageNum}
                          variant={page === pageNum ? "default" : "ghost"}
                          size="sm"
                          onClick={() => setPage(pageNum)}
                          className={`h-8 w-8 rounded-full text-xs font-bold ${page === pageNum ? 'bg-foreground text-background hover:bg-foreground/90' : ''}`}
                        >
                          {pageNum}
                        </Button>
                      );
                    })}
                  </div>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setPage(p => Math.min(totalPages, p + 1))} 
                    disabled={page >= totalPages}
                    className="h-9 px-4 text-[10px] font-semibold uppercase tracking-wide"
                  >
                    Next <ChevronRight className="ml-1 h-3 w-3" />
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}