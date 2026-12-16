"use client";

import dynamic from "next/dynamic";

// Copilot panel is heavy and closed by default — load lazily.
export const AiCopilotModal = dynamic(
  () =>
    import("@/components/ai/ai-copilot-modal").then((m) => m.AiCopilotModal),
  { ssr: false }
);
