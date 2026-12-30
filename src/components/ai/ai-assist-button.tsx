"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";

interface AiAssistButtonProps {
  isOpen: boolean;
  onClick: () => void;
  className?: string;
}

export function AiAssistButton({ isOpen, onClick, className }: AiAssistButtonProps) {
  return (
    <button
      onClick={onClick}
      type="button"
      className={cn(
        "relative group overflow-hidden h-11 px-5 rounded-full font-black text-xs uppercase tracking-wider flex items-center gap-2.5 transition-all duration-300 active:scale-[0.98]",
        isOpen
          ? "bg-primary text-primary-foreground shadow-[0_8px_20px_rgba(255,90,31,0.35)]"
          : "bg-foreground text-background hover:opacity-90 shadow-[0_8px_20px_rgba(16,16,16,0.18)]",
        className
      )}
      aria-label="Open Rehanza AI Business Copilot"
      aria-expanded={isOpen}
    >
      {/* Background ambient glow effect */}


      {/* Sparkle Icon */}
      <div className="relative flex items-center justify-center">
        <Sparkles
          className={cn(
            "h-4 w-4 transition-transform duration-300",
            "rotate-0 group-hover:rotate-12 group-hover:scale-110"
          )}
        />
        <span className="absolute -top-0.5 -right-0.5 hidden">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-500 opacity-75" />
          <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-orange-400" />
        </span>
      </div>

      <span className="relative font-extrabold tracking-widest text-[11px] font-headline">
        AI ASSIST
      </span>
    </button>
  );
}

