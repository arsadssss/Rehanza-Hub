'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Store,
  Package,
  Wallet
} from 'lucide-react';
import { cn } from '@/lib/utils';

const bottomNavItems = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Home' },
  { href: '/marketplace', icon: Store, label: 'Sales' },
  { href: '/products', icon: Package, label: 'Products' },
  { href: '/finance', icon: Wallet, label: 'Finance' },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const currentPath = pathname ?? '';

  // Sales covers the Store pages; Finance covers its tab pages.
  const isItemActive = (href: string) => {
    if (href === '/dashboard') return currentPath === '/dashboard';
    if (href === '/marketplace') {
      return (
        currentPath === '/marketplace' ||
        currentPath.startsWith('/marketplace/') ||
        currentPath === '/website' ||
        currentPath.startsWith('/website/')
      );
    }
    if (href === '/finance') {
      return ['/finance', '/payments', '/expenses', '/reconciliation', '/wholesale-pricing'].some(
        (p) => currentPath === p || currentPath.startsWith(p + '/')
      );
    }
    return currentPath === href || currentPath.startsWith(href + '/');
  };

  return (
    <nav className="fixed bottom-3 left-3 right-3 z-50 flex h-16 items-center justify-around rounded-full border border-border bg-card/95 px-2 shadow-[0_12px_32px_rgba(16,16,16,0.12)] backdrop-blur-xl md:hidden">
      {bottomNavItems.map((item) => {
        const isActive = isItemActive(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex flex-col items-center justify-center gap-1 flex-1 h-full transition-all duration-200",
              isActive ? "text-background" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <div className={cn(
              "flex items-center justify-center rounded-full px-4 py-1.5 transition-colors",
              isActive && "bg-foreground"
            )}>
              <item.icon className={cn(
                "h-5 w-5",
                isActive ? "stroke-[2.5px]" : "stroke-2"
              )} />
            </div>
            <span className={cn(
              "text-[10px] font-bold uppercase tracking-tighter",
              isActive ? "opacity-100" : "opacity-70"
            )}>
              {item.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
