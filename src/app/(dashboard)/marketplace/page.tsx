"use client";

import { FilterSelect } from "@/components/ui/filter-select";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { MarketplaceOrders } from "./marketplace-orders";
import { AllOrders } from "./all-orders";
import { PendingCards } from "./pending-cards";

// Sales Channels = All (both together) + Rehanza Store (rehanza.in,
// auto-sync) + Marketplace Orders (Amazon/Flipkart/Meesho/Myntra,
// added manually every day).
const WebsiteStoreContent = dynamic(
  () =>
    import("../_components/website-store-content").then(
      (m) => m.WebsiteStoreContent
    ),
  {
    ssr: false,
    loading: () => (
      <div className="mx-auto w-full max-w-7xl space-y-4 px-4 py-6 sm:px-6 lg:px-8">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    ),
  }
);

function MarketplacePageContent() {
  const [view, setView] = useState<"all" | "store" | "orders">("store");
  const searchParams = useSearchParams();
  useEffect(() => {
    const tab = searchParams.get('tab');
    if (tab === 'orders') setView('orders');
    else if (tab === 'all') setView('all');
    else if (tab === 'store') setView('store');
  }, [searchParams]);
  return (
    <div>
      <div className="space-y-3 px-4 pt-4 md:px-6 md:pt-6">
        <PendingCards />
        <FilterSelect label="Sales channel" value={view} onChange={setView} className="sm:max-w-xs"
          options={[{ value: "all", label: "All" }, { value: "store", label: "Rehanza Store" }, { value: "orders", label: "Marketplace Orders" }]} />
      </div>
      {view === "store" ? (
        <WebsiteStoreContent />
      ) : (
        <div className="p-4 md:p-6">
          {view === "all" ? <AllOrders /> : <MarketplaceOrders />}
        </div>
      )}
    </div>
  );
}

export default function MarketplacePage() {
  return (
    <Suspense fallback={null}>
      <MarketplacePageContent />
    </Suspense>
  );
}
