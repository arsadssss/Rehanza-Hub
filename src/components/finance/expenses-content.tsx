"use client"

import React, { useEffect, useState, useCallback } from 'react';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { formatINR } from '@/lib/format';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { 
  PlusCircle, 
  Pencil, 
  Trash2, 
  ArrowDownCircle, 
  TrendingUp, 
  TrendingDown, 
  Search, 
  FilterX, 
  Calendar,
  BarChart3,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { AddExpenseModal } from '@/app/(dashboard)/expenses/components/add-expense-modal';
import { AnimatedINR } from '@/components/finance/animated-inr';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/apiFetch';
import { 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  CartesianGrid, 
  Tooltip, 
  ResponsiveContainer
} from 'recharts';

const EXPENSE_TEXT_EN: Record<string,string> = {
  'Packaging — Delhi se mangwaya': 'Packaging — ordered from Delhi',
  'Makhana — local market se': 'Makhana — from local market',
  'Rehanza Shop ratings ke liye products order': 'Products ordered for Rehanza Shop ratings',
  'Khana + other kharcha — Makhana lane gaya tha': 'Food + other expenses — went to bring Makhana',
  'Petrol — Makhana transport': 'Petrol — Makhana transport',
};
const expenseText = (s: string) => EXPENSE_TEXT_EN[s] || s;

export type BusinessExpense = {
  id: string;
  description: string;
  amount: number;
  expense_date: string;
  is_deleted: boolean;
  created_by_name?: string;
};

const StatCard = ({ title, value, icon: Icon, tone, loading }: { title: string; value: number; icon: React.ElementType; tone: 'black' | 'orange' | 'white'; loading: boolean }) => (
    <Card className={cn("overflow-hidden rounded-2xl sm:rounded-[1.5rem] min-w-0", tone === 'black' && "finexy-card-black", tone === 'orange' && "finexy-card-orange")}>
        {loading ? <div className="p-2.5 min-h-[104px] sm:min-h-0 sm:p-6 flex items-center justify-center sm:justify-between"><Skeleton className={cn("h-10 w-40", tone === 'white' ? "bg-muted" : "bg-white/20")} /></div> : (
            <div className="relative min-h-[104px] p-2 sm:min-h-0 sm:p-4 lg:p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between">
                <div className="min-w-0">
                    <h3 className={cn("min-h-[2.25em] pr-5 text-[9px] leading-tight font-black uppercase tracking-normal sm:min-h-0 sm:pr-0 sm:text-[11px] sm:tracking-[0.14em]", tone === 'white' ? "text-muted-foreground" : "finexy-sub")}>{title}</h3>
                    <AnimatedINR value={value} className={cn("block text-[clamp(11px,4.1vw,18px)] leading-tight sm:text-2xl lg:text-4xl font-black font-headline tracking-tight tabular-nums mt-1 sm:mt-2 break-words", tone === 'white' ? "text-foreground" : "!text-white")} />
                </div>
                <div className={cn("absolute right-2 top-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full sm:static sm:h-9 sm:w-9 lg:h-10 lg:w-10", tone === 'white' ? "bg-primary/10 text-primary" : "bg-white/15 text-white")}>
                    <Icon className="h-3 w-3 sm:h-5 sm:w-5" />
                </div>
            </div>
        )}
    </Card>
);

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="bg-card text-foreground p-4 border border-border shadow-xl rounded-xl">
        <p className="text-[10px] font-black text-muted-foreground uppercase tracking-widest mb-1">
          {format(new Date(label), 'dd MMM yyyy')}
        </p>
        <p className="text-lg font-black text-primary leading-tight">
          {formatINR(payload[0].value)}
        </p>
        <p className="text-[10px] font-bold text-muted-foreground mt-1 uppercase">Total Spent</p>
      </div>
    );
  }
  return null;
};

export function ExpensesContent() {
  const { toast } = useToast();
  const [isMounted, setIsMounted] = useState(false);
  const [expenses, setExpenses] = useState<BusinessExpense[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Account detection state
  const [activeAccountId, setActiveAccountId] = useState<string | null>(null);

  // Summary Stats
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [netCashFlow, setNetCashFlow] = useState<number | null>(0);
  const [filteredSummary, setFilteredSummary] = useState({ total: 0, biggest: 0, average: 0 });
  const [weeklySpend, setWeeklySpend] = useState(0);
  
  // Analytics State
  const [trendData, setTrendData] = useState<any[]>([]);
  const [loadingTrend, setLoadingTrend] = useState(true);

  // Modals
  const [isAddExpenseOpen, setIsAddExpenseOpen] = useState(false);
  const [expenseToEdit, setExpenseToEdit] = useState<BusinessExpense | null>(null);
  const [itemToDelete, setItemToDelete] = useState<{id: string, description: string} | null>(null);

  // Pagination & Filters
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRows, setTotalRows] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [userFilter, setUserFilter] = useState('all');
  const [rangeFilter, setRangeFilter] = useState('all');
  const [users, setUsers] = useState<{id: string, name: string}[]>([]);

  const fetchUsers = useCallback(async () => {
    try {
      const res = await apiFetch('/api/users');
      if (res.ok) setUsers(await res.json());
    } catch (e) { console.error(e); }
  }, []);

  const fetchTrend = useCallback(async () => {
    setLoadingTrend(true);
    try {
      const res = await fetch('/api/expenses/analytics');
      if (res.ok) {
        const data = await res.json();
        setTrendData(data.trend || []);
      }
    } catch (e) { console.error(e); }
    finally { setLoadingTrend(false); }
  }, []);

  const fetchFinanceSummary = useCallback(async () => {
    if (!activeAccountId) return;
    setLoading(true);
    try {
        const accountsRes = await fetch('/api/accounts');
        const accountsData = await accountsRes.json();
        
        let totalGlobalPayouts = 0;
        if (accountsData.success && Array.isArray(accountsData.data)) {
          const payoutPromises = accountsData.data.filter((acc: any) => !acc.unmapped).map((acc: any) => 
            fetch('/api/payments-summary', {
              headers: { 'x-account-id': acc.id }
            }).then(r => r.json())
          );
          const summaries = await Promise.all(payoutPromises);
          if (summaries.some((s: any) => !s || s.success === false)) throw new Error('Partial payout data');
          totalGlobalPayouts = summaries.reduce((sum, s) => sum + (Number(s.total_received) || 0), 0);
        }

        const res = await apiFetch('/api/finance-summary');
        if (!res.ok) throw new Error('Failed to fetch global finance summary');
        const data = await res.json();
        
        setTotalExpenses(data.total_expenses);
        setWeeklySpend(data.weekly_spend);
        setNetCashFlow(Math.round((totalGlobalPayouts - data.total_expenses + Number.EPSILON) * 100) / 100); // dono account received − total expenses (Overview jaisi hi definition)
        
    } catch (error: any) {
        setNetCashFlow(null);
        toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
        setLoading(false);
    }
  }, [toast, activeAccountId]);

  const fetchExpenses = useCallback(async () => {
    try {
        const params = new URLSearchParams({ 
          page: page.toString(), 
          search: searchTerm,
          user: userFilter,
          range: rangeFilter
        });
        const res = await apiFetch(`/api/expenses?${params.toString()}`);
        if (!res.ok) throw new Error('Failed to fetch expenses');
        const { data, count, totalPages, summary } = await res.json();
        if (summary) setFilteredSummary(summary);
        setExpenses(data);
        setTotalRows(count);
        setTotalPages(totalPages);
    } catch(error: any) {
        toast({ variant: "destructive", title: "Error", description: 'Failed to fetch business expenses.' });
    }
  }, [toast, page, searchTerm, userFilter, rangeFilter]);

  useEffect(() => {
    setIsMounted(true);
    const id = sessionStorage.getItem("active_account");
    if (id) setActiveAccountId(id);

    const handleAccountInit = () => {
      const freshId = sessionStorage.getItem("active_account");
      if (freshId) setActiveAccountId(freshId);
    };

    window.addEventListener('active-account-changed', handleAccountInit);
    return () => window.removeEventListener('active-account-changed', handleAccountInit);
  }, []);

  useEffect(() => {
    fetchUsers();
    fetchTrend();
    if (activeAccountId) fetchFinanceSummary(); 
  }, [fetchUsers, fetchFinanceSummary, fetchTrend, activeAccountId]);

  useEffect(() => {
    fetchExpenses(); 
  }, [fetchExpenses, activeAccountId]);

  const handleConfirmDelete = async () => {
    if (!itemToDelete) return;
    try {
        const res = await apiFetch(`/api/expenses?id=${itemToDelete.id}`, { 
          method: 'DELETE',
        });
        if (!res.ok) throw new Error('Failed to delete');
        toast({ title: 'Success', description: `Deleted ${itemToDelete.description}` });
        fetchFinanceSummary(); 
        fetchExpenses();
        fetchTrend();
    } catch (error: any) {
        setNetCashFlow(null);
        toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
        setItemToDelete(null);
    }
  };

  const resetFilters = () => {
    setSearchTerm('');
    setUserFilter('all');
    setRangeFilter('all');
    setPage(1);
  };

  if (!isMounted) {
    return <div className="p-6 space-y-6"><Skeleton className="h-20 w-full" /><Skeleton className="h-64 w-full" /></div>;
  }

  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <AddExpenseModal 
          isOpen={isAddExpenseOpen || !!expenseToEdit} 
          onClose={() => { setIsAddExpenseOpen(false); setExpenseToEdit(null); }} 
          onSuccess={() => { fetchFinanceSummary(); fetchExpenses(); fetchTrend(); }} 
          expense={expenseToEdit} 
        />
        <AlertDialog open={!!itemToDelete} onOpenChange={() => setItemToDelete(null)}>
            <AlertDialogContent className="bg-card border-border rounded-[1.5rem] text-foreground shadow-xl">
                <AlertDialogHeader><AlertDialogTitle>Confirm Delete</AlertDialogTitle><AlertDialogDescription>This action cannot be undone.</AlertDialogDescription></AlertDialogHeader>
                <AlertDialogFooter><AlertDialogCancel>Cancel</AlertDialogCancel><AlertDialogAction onClick={handleConfirmDelete} className="bg-destructive text-white hover:bg-destructive/90">Delete</AlertDialogAction></AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>

        <div className="crm-kpi-grid crm-kpi-grid--three grid grid-cols-3 gap-1.5 sm:gap-4 lg:gap-6">
            <StatCard title="Total Expenses · All Business" value={totalExpenses} icon={ArrowDownCircle} tone="white" loading={loading} />
            <Card className="finexy-card-black overflow-hidden rounded-2xl sm:rounded-[1.5rem] min-w-0">
                <div className="relative min-h-[104px] p-2 sm:min-h-0 sm:p-4 lg:p-6 flex flex-col sm:flex-row justify-between items-stretch sm:items-start">
                    <div className="min-w-0 flex flex-col">
                        <p className="order-1 min-h-[2.25em] pr-5 text-[9px] leading-tight font-black uppercase tracking-normal sm:min-h-0 sm:pr-0 sm:text-[11px] sm:tracking-[0.14em] finexy-sub">Net Cash Flow</p>
                        <p title="Received from both accounts − total expenses" className="order-3 mt-1.5 text-[9px] leading-tight finexy-sub sm:order-2 sm:mt-0.5 sm:text-[11px] sm:font-semibold"><span className="sm:hidden">Both accounts − expenses</span><span className="hidden sm:inline">Received from both accounts − total expenses</span></p>
                        {loading ? <Skeleton className="order-2 mt-1 h-8 w-32 bg-white/20 sm:order-3 sm:mt-2" /> : netCashFlow === null ? <span className="order-2 block text-2xl font-black text-white">—</span> : <AnimatedINR value={netCashFlow} className="order-2 block text-[clamp(11px,4.1vw,18px)] leading-tight sm:order-3 sm:text-2xl lg:text-4xl font-black font-headline tracking-tight tabular-nums mt-1 sm:mt-2 break-words text-white" />}
                    </div>
                    <div className="absolute right-2 top-2 flex h-5 w-5 shrink-0 items-center justify-center rounded-full sm:static sm:h-9 sm:w-9 lg:h-10 lg:w-10 bg-white/15 text-white">
                        {(netCashFlow ?? 0) >= 0 ? <TrendingUp className="h-3 w-3 sm:h-5 sm:w-5" /> : <TrendingDown className="h-3 w-3 sm:h-5 sm:w-5" />}
                    </div>
                </div>
            </Card>
            <StatCard title="Weekly Spend · All Business" value={weeklySpend} icon={Calendar} tone="orange" loading={loading} />
        </div>

        {/* Analytics Section - Dynamic 7-Day Trend */}
        <Card className="overflow-hidden">
          <CardHeader>
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center bg-primary/10 rounded-full">
                <BarChart3 className="h-5 w-5 text-primary" />
              </div>
              <CardTitle className="text-base font-semibold">Expense Trends</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] w-full min-w-0 mt-4">
              {loadingTrend ? <Skeleton className="h-full w-full rounded-[1.5rem]" /> : (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={trendData} margin={{ top: 24, right: 10, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#087346" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#087346" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.05)" />
                    <XAxis 
                      dataKey="date" 
                      tick={{ fontSize: 11, fill: '#71717a', fontWeight: 600 }} 
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val) => format(new Date(val), 'dd MMM')}
                    />
                    <YAxis
                      domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.15)]}
                      tick={{ fontSize: 11, fill: '#71717a', fontWeight: 600 }} 
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(val) => `₹${val}`}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    <Area 
                      type="monotone" 
                      dataKey="total" 
                      stroke="#087346"
                      strokeWidth={3}
                      fillOpacity={1} 
                      fill="url(#colorTotal)" 
                      isAnimationActive animationDuration={1100} animationEasing="ease-out"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Listing and Filters */}
        <Card className="overflow-hidden">
            <CardHeader className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b border-border pb-5 px-6">
                <CardTitle className="text-base font-semibold">Expenses</CardTitle>
                <Button onClick={() => setIsAddExpenseOpen(true)} className="h-11 font-bold">
                  <PlusCircle className="mr-2 h-4 w-4" /> Add Expense
                </Button>
            </CardHeader>
            <CardContent className="p-5 sm:p-6">
                {/* Filter Bar */}
                <div className="grid grid-cols-1 md:grid-cols-4 lg:grid-cols-5 gap-4 mb-8 items-end">
                  <div className="space-y-1.5 md:col-span-2">
                    <label className="text-[10px] font-bold uppercase text-muted-foreground ml-1">Search Description</label>
                    <div className="relative">
                      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input 
                        placeholder="Search for something..." 
                        value={searchTerm} 
                        onChange={e => { setSearchTerm(e.target.value); setPage(1); }} 
                        className="pl-9 h-11 rounded-full bg-card border-border"
                      />
                    </div>
                  </div>
                  
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase text-muted-foreground ml-1">Added By</label>
                    <Select value={userFilter} onValueChange={(v) => { setUserFilter(v); setPage(1); }}>
                      <SelectTrigger className="h-11 rounded-full bg-card border-border text-foreground">
                        <SelectValue placeholder="All Users" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Users</SelectItem>
                        {users.map(u => <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold uppercase text-muted-foreground ml-1">Time Period</label>
                    <Select value={rangeFilter} onValueChange={(v) => { setRangeFilter(v); setPage(1); }}>
                      <SelectTrigger className="h-11 rounded-full bg-card border-border text-foreground">
                        <SelectValue placeholder="All Time" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Time</SelectItem>
                        <SelectItem value="today">Today Only</SelectItem>
                        <SelectItem value="7d">Last 7 Days</SelectItem>
                        <SelectItem value="30d">Last 30 Days</SelectItem>
                        <SelectItem value="month">Current Month</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>

                  <Button variant="ghost" size="icon" onClick={resetFilters} className="h-11 w-11 rounded-full hover:bg-destructive/10 hover:text-destructive transition-colors">
                    <FilterX className="h-4 w-4" />
                  </Button>
                </div>

                {/* Current view summary chips (aggregated from fetched rows) */}
                {loading ? (
                  <div className="flex flex-wrap gap-2 mb-5" aria-busy="true">
                    {[1,2,3,4].map(i => <Skeleton key={i} className="h-9 w-36 rounded-full" />)}
                  </div>
                ) : expenses.length > 0 && (
                  <div className="flex flex-wrap gap-2 mb-5">
                    <span className="rounded-full bg-[#111111] text-white px-4 py-2 text-xs font-black">
                      Filtered total · {formatINR(filteredSummary.total)}
                    </span>
                    <span className="rounded-full bg-muted text-muted-foreground px-4 py-2 text-xs font-black">
                      {totalRows} entries
                    </span>
                    <span className="rounded-full bg-[#087346]/10 text-[#087346] px-4 py-2 text-xs font-black">
                      Biggest · {formatINR(filteredSummary.biggest)}
                    </span>
                    <span className="rounded-full bg-muted text-muted-foreground px-4 py-2 text-xs font-black">
                      Average · {formatINR(filteredSummary.average)}
                    </span>
                  </div>
                )}

                <div className="rounded-[1.5rem] border border-border overflow-hidden bg-card">
                  <Table>
                      <TableHeader className="bg-muted/50">
                          <TableRow className="border-border/50 h-14">
                              <TableHead className="px-6 font-bold text-[10px] uppercase tracking-widest text-muted-foreground">Date</TableHead>
                              <TableHead className="px-6 font-bold text-[10px] uppercase tracking-widest text-muted-foreground">Description</TableHead>
                              <TableHead className="px-6 text-right font-bold text-[10px] uppercase tracking-widest text-muted-foreground">Amount</TableHead>
                              <TableHead className="px-6 font-bold text-[10px] uppercase tracking-widest text-muted-foreground">Added By</TableHead>
                              <TableHead className="px-6 text-right font-bold text-[10px] uppercase tracking-widest text-muted-foreground">Actions</TableHead>
                          </TableRow>
                      </TableHeader>
                      <TableBody>
                          {loading ? [1,2,3,4,5].map(i => (
                            <TableRow key={i} className="border-border h-16"><TableCell colSpan={5}><Skeleton className="h-8 w-full" /></TableCell></TableRow>
                          )) : expenses.length > 0 ? expenses.map(e => (
                              <TableRow key={e.id} className="border-border hover:bg-muted/50 transition-colors h-16">
                                  <TableCell className="px-6 font-medium text-xs">{format(new Date(e.expense_date), 'dd MMM yyyy')}</TableCell>
                                  <TableCell className="px-6 font-bold text-sm text-foreground">{expenseText(e.description)}</TableCell>
                                  <TableCell className="px-6 text-right font-black text-rose-600 ">{formatINR(e.amount)}</TableCell>
                                  <TableCell className="px-6">
                                      <div className="flex items-center gap-2">
                                          <div className="h-7 w-7 rounded-full bg-primary/10 flex items-center justify-center text-primary font-black text-[10px]">
                                            {(e.created_by_name || "S").charAt(0).toUpperCase()}
                                          </div>
                                          <span className="text-[11px] font-bold text-muted-foreground uppercase">{e.created_by_name || "System"}</span>
                                      </div>
                                  </TableCell>
                                  <TableCell className="px-6 text-right">
                                      <div className="flex justify-end gap-1">
                                          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full hover:bg-primary/10 hover:text-primary transition-colors" onClick={() => setExpenseToEdit(e)}><Pencil className="h-4 w-4" /></Button>
                                          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full hover:bg-destructive/10 hover:text-destructive transition-colors" onClick={() => setItemToDelete({id: e.id, description: e.description})}><Trash2 className="h-4 w-4" /></Button>
                                      </div>
                                  </TableCell>
                              </TableRow>
                          )) : (
                            <TableRow>
                              <TableCell colSpan={5} className="h-32 text-center text-muted-foreground italic">No expenses match your filters.</TableCell>
                            </TableRow>
                          )}
                      </TableBody>
                  </Table>
                </div>

                {/* Pagination Controls */}
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mt-8">
                  <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    {loading ? 'Loading…' : <>Showing <span className="text-foreground">{(page - 1) * 10 + 1}</span> to <span className="text-foreground">{Math.min(page * 10, totalRows)}</span> of <span className="text-foreground">{totalRows}</span> expenses</>}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2 max-w-full">
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setPage(p => Math.max(1, p - 1))} 
                      disabled={page === 1}
                      className="h-10 px-4 rounded-full font-bold text-[10px] uppercase tracking-tighter"
                    >
                      <ChevronLeft className="mr-1 h-3 w-3" /> Previous
                    </Button>
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map(pageNum => (
                        <Button
                          key={pageNum}
                          variant={page === pageNum ? "default" : "ghost"}
                          size="sm"
                          onClick={() => setPage(pageNum)}
                          className={cn("h-8 w-8 rounded-full font-black text-xs", page === pageNum && "shadow-md shadow-primary/20")}
                        >
                          {pageNum}
                        </Button>
                      ))}
                    </div>
                    <Button 
                      variant="outline" 
                      size="sm" 
                      onClick={() => setPage(p => Math.min(totalPages, p + 1))} 
                      disabled={page >= totalPages}
                      className="h-10 px-4 rounded-full font-bold text-[10px] uppercase tracking-tighter"
                    >
                      Next <ChevronRight className="ml-1 h-3 w-3" />
                    </Button>
                  </div>
                </div>
            </CardContent>
        </Card>
    </div>
  );
}
