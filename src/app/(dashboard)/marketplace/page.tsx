"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/apiFetch";
import { resolveActiveAccount } from "@/lib/account";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Store,
  Plus,
  RefreshCw,
  Clock,
  PackageCheck,
  CalendarDays,
  CreditCard,
  Wallet,
  BarChart3,
  ShieldCheck,
  Building2,
  AlertCircle,
} from "lucide-react";
import { AccountCard } from "./_components/account-card";
import { AddAccountDialog } from "./_components/add-account-dialog";
import { LiveOrdersSection } from "./_components/live-orders-section";
import { UpcomingPaymentsTab } from "./_components/upcoming-payments-tab";
import { UnscheduledPaymentsTab } from "./_components/unscheduled-payments-tab";
import { CompletedPaymentsTab } from "./_components/completed-payments-tab";
import { PaymentsGraphTab } from "./_components/payments-graph-tab";
import { MeeshoPaymentsDTO } from "@/lib/meesho/types";
import { WebsiteStoreContent } from "../_components/website-store-content";

interface MarketplaceAccount {
  accountId: string;
  accountName: string;
  displayName: string;
  supplierName: string | null;
  supplierId: string | null;
  identifier: string | null;
  connectionStatus: string;
  lastSync: string | null;
  autoSyncEnabled: boolean;
}

export default function MarketplacePage() {
  const { toast } = useToast();

  const [activeChannelTab, setActiveChannelTab] = useState<'meesho' | 'store'>('meesho');

  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'store') setActiveChannelTab('store');
  }, []);

  const [accounts, setAccounts] = useState<MarketplaceAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);
  const [loadingAccounts, setLoadingAccounts] = useState(true);
  const [accountFetchError, setAccountFetchError] = useState<string | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [isAddAccountOpen, setIsAddAccountOpen] = useState(false);

  // Scoped metrics
  const [orderMetrics, setOrderMetrics] = useState({
    pending: 0,
    readyToShip: 0,
    shipped: 0,
    cancelled: 0,
    totalOrders: 0,
    lastSync: null as string | null,
  });

  const [payments, setPayments] = useState<MeeshoPaymentsDTO | null>(null);

  // 1. Fetch available accounts
  const fetchAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    setAccountFetchError(null);
    try {
      const res = await apiFetch("/api/marketplace/meesho/accounts");
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to load marketplace accounts");
      }

      if (Array.isArray(data.accounts)) {
        setAccounts(data.accounts);

        // Explicit account selection rules:
        setSelectedAccountId((current) => {
          // If current selection is still valid in loaded accounts, retain it
          if (current && data.accounts.some((a: any) => a.accountId === current)) {
            return current;
          }

          // Prioritize active account from sessionStorage if present in accounts
          const storedActive = typeof window !== "undefined" ? sessionStorage.getItem("active_account") : null;
          if (storedActive) {
            const matchedStored = data.accounts.find((a: any) => a.accountId === storedActive);
            if (matchedStored) {
              return matchedStored.accountId;
            }
          }

          // Connected accounts priority:
          const connectedAccounts = data.accounts.filter((a: any) => a.connectionStatus === "connected");
          if (connectedAccounts.length >= 1) {
            return connectedAccounts[0].accountId;
          }

          // Fallback to first available account or null if none exist
          return data.accounts[0]?.accountId || null;
        });
      }
    } catch (err: any) {
      console.error("[Marketplace] Error fetching accounts:", err);
      setAccountFetchError(err.message || "Failed to fetch accounts");
      toast({
        variant: "destructive",
        title: "Account Discovery Failed",
        description: err.message,
      });
    } finally {
      setLoadingAccounts(false);
    }
  }, [toast]);

  useEffect(() => {
    fetchAccounts();
  }, [fetchAccounts]);

  const selectedAccount = accounts.find((a) => a.accountId === selectedAccountId) || null;

  // 2. Fetch scoped data for selected account
  const fetchAccountData = useCallback(async (accId: string) => {
    if (!accId) return;
    setLoadingData(true);

    try {
      // Fetch Live Orders scoped to accId
      const orderPromise = apiFetch(`/api/marketplace/meesho/orders/sync/status?accountId=${accId}`)
        .then((r) => r.json())
        .catch(() => null);

      // Fetch Payments scoped to accId
      const paymentPromise = apiFetch(`/api/marketplace/meesho/payments?accountId=${accId}`)
        .then((r) => r.json())
        .catch(() => null);

      const [orderRes, paymentRes] = await Promise.all([orderPromise, paymentPromise]);

      if (orderRes?.success && orderRes.data) {
        setOrderMetrics({
          pending: orderRes.data.statusBreakdown?.pending || 0,
          readyToShip: orderRes.data.statusBreakdown?.ready_to_ship || 0,
          shipped: orderRes.data.statusBreakdown?.shipped || 0,
          cancelled: orderRes.data.statusBreakdown?.cancelled || 0,
          totalOrders: orderRes.data.totalOrders || 0,
          lastSync: orderRes.data.lastSync || null,
        });
      } else {
        setOrderMetrics({
          pending: 0,
          readyToShip: 0,
          shipped: 0,
          cancelled: 0,
          totalOrders: 0,
          lastSync: null,
        });
      }

      if (paymentRes?.success && paymentRes.data) {
        setPayments(paymentRes.data);
      } else {
        setPayments(null);
      }
    } catch (err) {
      console.error("[Marketplace] Error fetching account data:", err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (selectedAccountId) {
      fetchAccountData(selectedAccountId);
    } else {
      setOrderMetrics({
        pending: 0,
        readyToShip: 0,
        shipped: 0,
        cancelled: 0,
        totalOrders: 0,
        lastSync: null,
      });
      setPayments(null);
    }
  }, [selectedAccountId, fetchAccountData]);

  // Handle new account creation
  const handleAccountCreated = async (newAccount: { accountId: string; accountName: string }) => {
    await fetchAccounts();
    setSelectedAccountId(newAccount.accountId);
  };

  return (
    <Tabs
      value={activeChannelTab}
      onValueChange={(v) => setActiveChannelTab(v as 'meesho' | 'store')}
      className="flex-1 min-w-0 w-full"
    >
      <div className="px-4 sm:px-6 lg:px-8 pt-4 sm:pt-6 lg:pt-8 max-w-7xl mx-auto w-full min-w-0">
        <TabsList className="grid grid-cols-2 w-full max-w-sm h-auto">
          <TabsTrigger value="meesho" className="text-xs py-2">
            Meesho
          </TabsTrigger>
          <TabsTrigger value="store" className="text-xs py-2">
            Store
          </TabsTrigger>
        </TabsList>
      </div>

      <TabsContent value="meesho">
    <div className="flex-1 min-w-0 w-full space-y-6 p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto">
      {/* Page Header with Multi-Account Selector */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-primary/10 text-primary">
              <Store className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Meesho
              </h1>
              <p className="text-sm text-muted-foreground">Accounts, live orders and supplier payments.</p>
            </div>
          </div>
        </div>

        {/* Account Selector & Add Account Button */}
        <div className="flex flex-wrap items-center gap-2.5 self-start md:self-center max-w-full">
          {loadingAccounts ? (
            <Skeleton className="h-10 w-48 rounded-full" />
          ) : (
            <div className="flex items-center gap-2">
              <Select
                value={selectedAccountId || ""}
                onValueChange={(val) => setSelectedAccountId(val)}
                disabled={accounts.length === 0}
              >
                <SelectTrigger className="w-[200px] sm:w-[240px] h-10 text-xs font-medium rounded-full bg-card text-foreground border-border backdrop-blur-none">
                  <Store className="w-3.5 h-3.5 mr-2 text-primary shrink-0" />
                  <SelectValue placeholder={accounts.length === 0 ? "No accounts available" : "Select Account"} />
                </SelectTrigger>
                <SelectContent className="bg-card text-foreground border-border shadow-sm backdrop-blur-none">
                  {accounts.map((acc) => (
                    <SelectItem key={acc.accountId} value={acc.accountId} className="text-xs text-foreground focus:bg-muted focus:text-foreground">
                      <div className="flex items-center gap-2">
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            acc.connectionStatus === "connected"
                              ? "bg-emerald-500"
                              : acc.connectionStatus === "expired"
                              ? "bg-amber-500"
                              : "bg-muted-foreground/40"
                          }`}
                        />
                        <span className="font-medium">{acc.displayName || acc.accountName}</span>
                        {acc.identifier && (
                          <span className="text-[10px] text-muted-foreground font-mono">
                            ({acc.identifier})
                          </span>
                        )}
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Button
                onClick={() => setIsAddAccountOpen(true)}
                size="sm"
                className="h-10 text-xs gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Add Meesho Account</span>
                <span className="sm:hidden">Add</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Account Status Card */}
      {loadingAccounts ? (
        <Card className="border-border p-6">
          <div className="space-y-3">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-20 w-full" />
          </div>
        </Card>
      ) : accountFetchError ? (
        <Card className="border-destructive/40 bg-destructive/5 p-6 text-center space-y-3">
          <p className="text-xs text-destructive font-medium">{accountFetchError}</p>
          <Button variant="outline" size="sm" onClick={fetchAccounts} className="text-xs gap-1.5">
            <RefreshCw className="w-3.5 h-3.5" />
            Retry Discovery
          </Button>
        </Card>
      ) : selectedAccount ? (
        <AccountCard
          account={selectedAccount}
          onRefresh={async () => {
            if (selectedAccountId) {
              await fetchAccounts();
              await fetchAccountData(selectedAccountId);
            }
          }}
          onStatusChanged={fetchAccounts}
        />
      ) : (
        <Card className="border-border p-6 text-center">
          <p className="text-xs text-muted-foreground">No accounts found. Please add a Meesho account.</p>
        </Card>
      )}

      {/* Live Orders Section */}
      <LiveOrdersSection
        loading={loadingData}
        orders={orderMetrics}
        accountName={selectedAccount?.displayName || selectedAccount?.accountName || "Selected Account"}
      />

      {/* Payments Section mirroring official Meesho Supplier Hub */}
      <div className="space-y-4 pt-2 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-foreground tracking-tight flex items-center gap-2">
            <CreditCard className="w-5 h-5 text-primary" />
            Supplier Payments
          </h2>
          {payments?.lastSyncedAt && (
            <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground self-start sm:self-center">
              Synced: {new Date(payments.lastSyncedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}
            </Badge>
          )}
        </div>

        <Tabs defaultValue="upcoming" className="space-y-4 min-w-0">
          <TabsList className="flex w-full max-w-full justify-start gap-1 overflow-x-auto h-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:grid sm:grid-cols-4 sm:overflow-visible">
            <TabsTrigger value="upcoming" className="shrink-0 min-w-0 px-3 lg:px-4 text-xs py-2 gap-1.5">
              <CalendarDays className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Upcoming Payments</span>
            </TabsTrigger>
            <TabsTrigger value="unscheduled" className="shrink-0 min-w-0 px-3 lg:px-4 text-xs py-2 gap-1.5">
              <Clock className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Unscheduled Payments</span>
              {payments?.unscheduled?.count ? (
                <Badge variant="secondary" className="ml-1 shrink-0 text-[10px] px-1.5 py-0 h-4 bg-muted-foreground/15">
                  {payments.unscheduled.count}
                </Badge>
              ) : null}
            </TabsTrigger>
            <TabsTrigger value="completed" className="shrink-0 min-w-0 px-3 lg:px-4 text-xs py-2 gap-1.5">
              <Wallet className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Completed Payments</span>
            </TabsTrigger>
            <TabsTrigger value="graph" className="shrink-0 min-w-0 px-3 lg:px-4 text-xs py-2 gap-1.5">
              <BarChart3 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Payments Over Time</span>
            </TabsTrigger>
          </TabsList>

          {/* Tab 1: Upcoming Payments */}
          <TabsContent value="upcoming" className="min-w-0">
            {loadingData ? (
              <div className="space-y-3">
                <Skeleton className="h-16 rounded-[1.5rem]" />
                <Skeleton className="h-64 rounded-[1.5rem]" />
              </div>
            ) : (
              <UpcomingPaymentsTab
                upcoming={
                  payments?.upcoming || {
                    header: {
                      headerAmount: "₹0.0",
                      netAmount: 0,
                      netOrderAmount: 0,
                      netPlatformRecovery: {},
                      netPlatformCompensation: {},
                    },
                    daywisePayments: [],
                    count: 0,
                  }
                }
              />
            )}
          </TabsContent>

          {/* Tab 2: Unscheduled Payments */}
          <TabsContent value="unscheduled" className="min-w-0">
            {loadingData ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <Skeleton className="h-24 rounded-[1.5rem]" />
                  <Skeleton className="h-24 rounded-[1.5rem]" />
                  <Skeleton className="h-24 rounded-[1.5rem]" />
                  <Skeleton className="h-24 rounded-[1.5rem]" />
                </div>
                <Skeleton className="h-64 rounded-[1.5rem]" />
              </div>
            ) : (
              <UnscheduledPaymentsTab
                unscheduled={
                  payments?.unscheduled || {
                    count: 0,
                    total: 0,
                    aggregated_data: {
                      totalOrderAmt: 0,
                      adsCost: 0,
                      referralAmt: 0,
                      totalNetOrderAmt: 0,
                    },
                    payoutUIList: [],
                  }
                }
              />
            )}
          </TabsContent>

          {/* Tab 3: Completed Payments */}
          <TabsContent value="completed" className="min-w-0">
            {loadingData ? (
              <Skeleton className="h-64 rounded-[1.5rem]" />
            ) : (
              <CompletedPaymentsTab
                completed={
                  payments?.completed || {
                    count: 0,
                    daywisePayments: [],
                    header: {
                      headerAmount: "₹0.0",
                      netAmount: 0,
                      netOrderAmount: 0,
                      netPlatformRecovery: {},
                      netPlatformCompensation: {},
                    },
                  }
                }
              />
            )}
          </TabsContent>

          {/* Tab 4: Payments Over Time */}
          <TabsContent value="graph" className="min-w-0">
            {loadingData ? (
              <Skeleton className="h-80 rounded-[1.5rem]" />
            ) : (
              <PaymentsGraphTab graph={payments?.graph} />
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Add Account Dialog */}
      <AddAccountDialog
        open={isAddAccountOpen}
        onOpenChange={setIsAddAccountOpen}
        onAccountCreated={handleAccountCreated}
      />
    </div>
      </TabsContent>

      <TabsContent value="store">
        <WebsiteStoreContent />
      </TabsContent>
    </Tabs>
  );
}

