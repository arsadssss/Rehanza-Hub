"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { MarketplaceOrders } from "./marketplace-orders";
import { AllOrders } from "./all-orders";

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

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all",
        active
          ? "bg-[#111111] text-white shadow-lg shadow-black/15"
          : "border border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400",
      )}
    >
      {children}
    </button>
  );
}

export default function MarketplacePage() {
  const [view, setView] = useState<"all" | "store" | "orders">("store");
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get('tab');
    if (tab === 'orders') setView('orders');
    else if (tab === 'all') setView('all');
  }, []);
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto px-4 pt-4 md:px-6 md:pt-6">
        <Pill active={view === "all"} onClick={() => setView("all")}>
          All
        </Pill>
        <Pill active={view === "store"} onClick={() => setView("store")}>
          Rehanza Store
        </Pill>
        <Pill active={view === "orders"} onClick={() => setView("orders")}>
          Marketplace Orders
        </Pill>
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
