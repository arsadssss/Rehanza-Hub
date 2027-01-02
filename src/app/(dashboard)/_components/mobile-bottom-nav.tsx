'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import {
  LayoutDashboard,
  Store,
  Package,
  Wallet,
  Menu,
  Boxes,
  CheckSquare,
  BarChart3,
  Settings,
  User,
  Truck,
  Tags,
  X,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { isNavItemActive } from './nav-active';
import { useGlidePill, glidePillClass } from './glide-pill';

const bottomNavItems = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Home' },
  { href: '/marketplace', icon: Store, label: 'Sales' },
  { href: '/products', icon: Package, label: 'Products' },
  { href: '/finance', icon: Wallet, label: 'Finance' },
];

// Pages that only exist in the desktop nav — reachable on mobile via More.
const moreItems = [
  { href: '/inventory', icon: Boxes, label: 'Inventory' },
  { href: '/tasks', icon: CheckSquare, label: 'Tasks' },
  { href: '/analytics', icon: BarChart3, label: 'Reports' },
  { href: '/vendors', icon: Truck, label: 'Vendors' },
  { href: '/wholesale-pricing', icon: Tags, label: 'Wholesale' },
  { href: '/settings', icon: Settings, label: 'Settings' },
  { href: '/profile', icon: User, label: 'Profile' },
];

export function MobileBottomNav() {
  const pathname = usePathname();
  const currentPath = pathname ?? '';
  const [moreOpen, setMoreOpen] = useState(false);

  const isItemActive = (href: string) => isNavItemActive(href, currentPath);
  const moreActive = moreItems.some((item) => isItemActive(item.href));
  const activeIndex = moreActive || moreOpen ? bottomNavItems.length
    : bottomNavItems.findIndex((item) => isItemActive(item.href));
  const { containerRef, setItemRef, pillStyle } = useGlidePill(activeIndex, [moreOpen], 56);

  const itemClass = (isActive: boolean) =>
    cn(
      'flex flex-col items-center justify-center gap-1 flex-1 h-full transition-all duration-200',
      isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
    );
  const pillClass = (isActive: boolean) =>
    cn(
      'relative z-10 flex items-center justify-center rounded-full px-4 py-1.5 transition-colors duration-200',
      isActive && 'text-background delay-100',
    );
  const labelClass = (isActive: boolean) =>
    cn('text-[10px] font-bold uppercase tracking-tighter', isActive ? 'opacity-100' : 'opacity-70');

  return (
    <>
      {moreOpen && (
        <div className="fixed inset-0 z-40 bg-black/30 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div
            className="absolute bottom-24 left-3 right-3 rounded-3xl border border-border bg-card p-3 shadow-[0_12px_32px_rgba(16,16,16,0.16)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-1 flex items-center justify-between px-2 py-1">
              <span className="text-xs font-black uppercase tracking-wide text-foreground">More</span>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMoreOpen(false)}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {moreItems.map((item) => {
              const isActive = isItemActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-2xl px-3 py-3 text-sm font-bold',
                    isActive ? 'bg-foreground text-background' : 'text-foreground hover:bg-muted',
                  )}
                >
                  <item.icon className="h-5 w-5" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}
      <nav ref={containerRef as any} className="crm-mobile-nav fixed bottom-3 left-3 right-3 z-50 flex h-16 items-center justify-around rounded-full border border-border bg-card/95 px-2 shadow-[0_12px_32px_rgba(16,16,16,0.12)] backdrop-blur-xl lg:hidden">
        <span aria-hidden className={glidePillClass} style={{ ...pillStyle, height: 32, marginTop: 6 }} />
        {bottomNavItems.map((item, i) => {
          const isActive = isItemActive(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              ref={setItemRef(i) as any}
              aria-current={isActive ? 'page' : undefined}
              className={cn(itemClass(isActive), 'relative z-10')}
            >
              <div className={pillClass(isActive)}>
                <item.icon className={cn('h-5 w-5', isActive ? 'stroke-[2.5px]' : 'stroke-2')} />
              </div>
              <span className={labelClass(isActive)}>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          aria-label="More pages"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
          ref={setItemRef(bottomNavItems.length) as any}
          className={cn(itemClass(moreActive || moreOpen), 'relative z-10')}
        >
          <div className={pillClass(moreActive || moreOpen)}>
            <Menu className={cn('h-5 w-5', moreActive || moreOpen ? 'stroke-[2.5px]' : 'stroke-2')} />
          </div>
          <span className={labelClass(moreActive || moreOpen)}>More</span>
        </button>
      </nav>
    </>
  );
}
