"use client";

import { useEffect } from "react";
import { resolveActiveAccount } from "@/lib/account";

export function AccountInitializer() {
  useEffect(() => {
    // Eagerly resolve and verify the active Rehanza account across the dashboard shell
    resolveActiveAccount();
    // One-time cleanup (Meesho removal): unregister the old notification
    // service worker and drop stale storage keys so browsers stop
    // serving/caching the removed feature.
    try {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker
          .getRegistrations()
          .then((regs) => regs.forEach((r) => r.unregister()))
          .catch(() => {});
      }
      ["app-theme"].forEach((k) => localStorage.removeItem(k));
    } catch {}
  }, []);

  return null;
}
