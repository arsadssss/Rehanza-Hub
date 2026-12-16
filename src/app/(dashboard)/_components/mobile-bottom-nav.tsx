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
  { href: '/payments', icon: Wallet, label: 'Finance' },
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
    if (href === '/payments') {
      return ['/payments', '/expenses', '/reconciliation', '/wholesale-pricing'].some(
        (p) => currentPath === p || currentPath.startsWith(p + '/')
      );
    }
    return currentPath === href || currentPath.startsWith(href + '/');
  };

  return (
    <nav className="glass-panel fixed bottom-0 left-0 right-0 z-50 h-16 border-t border-white/10 bg-slate-950/25 backdrop-blur-xl flex items-center justify-around px-2 md:hidden">
      {bottomNavItems.map((item) => {
        const isActive = isItemActive(item.href);

        return (
          <Link
            key={item.href}
            href={item.href}
            className={cn(
              "flex flex-col items-center justify-center gap-1 flex-1 h-full transition-all duration-200",
              isActive ? "text-primary" : "text-muted-foreground hover:text-foreground"
            )}
          >
            <div className={cn(
              "p-1.5 rounded-xl transition-colors",
              isActive && "bg-primary/10"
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
