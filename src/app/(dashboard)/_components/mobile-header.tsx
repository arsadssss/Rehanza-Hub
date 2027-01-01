'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Settings } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { GlobalSearch } from './global-search';
import { isNavItemActive } from './nav-active';
import { cn } from '@/lib/utils';

/**
 * Mobile header: logo + global search pill + settings.
 * Account switcher / Copilot / sync yahan bhi nahi hain (Sir, 17 Dec 2026) —
 * dashboard dono account combined dikhata hai, Copilot AI ASSIST se khulta hai.
 */
export function MobileHeader() {
  const pathname = usePathname();
  const isSettingsActive = isNavItemActive('/settings', pathname);

  return (
    <header className="sticky top-0 z-40 flex h-16 items-center gap-2.5 border-b border-border bg-card/95 px-4 backdrop-blur-xl lg:hidden">
      <Link href="/dashboard" className="flex shrink-0 items-center gap-2" aria-label="Rehanza Hub">
        <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-primary/10">
          <Image
            src="/images/favicon.png?v=2"
            alt="Rehanza Hub"
            width={36}
            height={36}
            unoptimized
            className="h-full w-full object-contain"
          />
        </span>
        <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="Live Sync: Online" />
      </Link>

      {/* Search form — reference pill, right me search icon */}
      <GlobalSearch
        formClassName="min-w-0 flex-1"
        inputClassName="h-10 w-full rounded-full border-2 border-foreground/80 bg-card pl-4 pr-11 text-sm font-medium text-foreground outline-none placeholder:text-muted-foreground focus:border-primary"
      />

      <Link
        href="/settings"
        aria-label="Settings"
        aria-current={isSettingsActive ? 'page' : undefined}
        className={cn(
          'flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors',
          isSettingsActive
            ? 'bg-foreground text-background shadow-sm'
            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
        )}
      >
        <Settings className="h-[18px] w-[18px]" />
      </Link>
    </header>
  );
}
