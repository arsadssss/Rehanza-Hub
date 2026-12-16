import React from "react";
import { TopNav } from "./_components/top-nav";
import { MobileHeader } from "./_components/mobile-header";
import { MobileBottomNav } from "./_components/mobile-bottom-nav";
import { AccountInitializer } from "@/components/account-initializer";
import { OrderNotificationListener } from "@/components/meesho/order-notification-listener";
import { AiChatProvider } from "@/components/ai/ai-chat-context";
import { AiCopilotModal } from "@/components/ai/ai-copilot-modal";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AccountInitializer />
      <OrderNotificationListener />
      <AiChatProvider>
        <div className="dashboard-shell flex min-h-screen w-full flex-col">
          <TopNav />
          <MobileHeader />
          <main className="relative flex min-w-0 flex-1 flex-col bg-transparent">
            <div className="w-full flex-1 pb-20 md:pb-0">
              {children}
            </div>
            <MobileBottomNav />
          </main>
        </div>
        <AiCopilotModal />
      </AiChatProvider>
    </>
  );
}
