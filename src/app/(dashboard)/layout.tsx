import { ActivityCards } from '@/components/activity-cards';
import React from "react";
import { AppShell } from "./_components/top-nav";
import { AccountInitializer } from "@/components/account-initializer";
import { AiChatProvider } from "@/components/ai/ai-chat-context";

import { AiCopilotModal } from "./_components/copilot-lazy";

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <AccountInitializer />
      <ActivityCards />
      <AiChatProvider>
        <AppShell>{children}</AppShell>
        <AiCopilotModal />
      </AiChatProvider>
    </>
  );
}
