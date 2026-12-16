"use client";

import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";

// Sales Channels = Store (rehanza.in) only. Meesho removed 16 Dec 2026.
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

export default function MarketplacePage() {
  return <WebsiteStoreContent />;
}
