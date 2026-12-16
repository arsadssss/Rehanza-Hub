import React from "react";
import { AppShell } from "./_components/top-nav";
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
        <AppShell>{children}</AppShell>
        <AiCopilotModal />
      </AiChatProvider>
    </>
  );
}
