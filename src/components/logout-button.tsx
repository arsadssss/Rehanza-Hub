'use client';

import { signOutDevice } from "@/lib/order-alerts/device";
import { LogOut } from "lucide-react";

export function LogoutButton() {
  return (
    <button
      onClick={() => signOutDevice()}
      className="flex w-full items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-all duration-200 group"
    >
      <LogOut className="h-3.5 w-3.5 transition-colors" />
      <span>Logout</span>
    </button>
  );
}
