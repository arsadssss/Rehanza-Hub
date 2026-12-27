"use client";

import { useEffect } from "react";
import { resolveActiveAccount } from "@/lib/account";

export function AccountInitializer() {
  useEffect(() => {
    // Eagerly resolve and verify the active Rehanza account across the dashboard shell
    resolveActiveAccount();
    // Retire only legacy workers. Preserve the new order notification worker.
    try {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistrations().then(regs => {
          for (const reg of regs) {
            const script = (reg.installing || reg.waiting || reg.active)?.scriptURL;
            if (script && new URL(script).pathname.includes("meesho")) void reg.unregister();
          }
        }).catch(() => {});
      }
      ["app-theme"].forEach((k) => localStorage.removeItem(k));
    } catch {}
  }, []);

  return null;
}
