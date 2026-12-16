'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Settings, Sparkles } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { isNavItemActive } from './nav-active';
import { useAiChat } from '@/components/ai/ai-chat-context';
import { cn } from '@/lib/utils';

export function MobileHeader() {
  const { isOpen, toggleChat } = useAiChat();
  const pathname = usePathname();
  const isSettingsActive = isNavItemActive('/settings', pathname);

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-border bg-card/95 px-4 backdrop-blur-xl md:hidden">
      <Link href="/dashboard" className="flex items-center gap-2.5">
        <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-primary/10">
          <Image
            src="/images/favicon.png"
            alt="Rehanza Hub"
            width={36}
            height={36}
            className="h-full w-full object-contain p-1"
          />
        </span>
        <span className="font-headline text-lg font-black tracking-tight text-foreground">
          Rehanza
        </span>
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="Live Sync: Online" />
      </Link>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={toggleChat}
          aria-label="Toggle Rehanza AI Business Copilot"
          aria-expanded={isOpen}
          className={cn(
            'flex h-9 items-center gap-1.5 rounded-full px-3 text-[11px] font-black uppercase tracking-wider transition-all active:scale-95',
            isOpen
              ? 'bg-primary text-primary-foreground shadow-[0_8px_20px_rgba(255,90,31,0.35)]'
              : 'bg-primary/10 text-primary'
          )}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span className="font-headline font-extrabold tracking-tight">AI</span>
        </button>
        <Link
          href="/settings"
          aria-label="Settings"
          aria-current={isSettingsActive ? 'page' : undefined}
          className={cn(
            'flex h-9 w-9 items-center justify-center rounded-full transition-colors',
            isSettingsActive
              ? 'bg-foreground text-background shadow-sm'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          )}
        >
          <Settings className="h-[18px] w-[18px]" />
        </Link>
      </div>
    </header>
  );
}
