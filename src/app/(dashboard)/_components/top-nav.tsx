'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import { useSession } from 'next-auth/react';
import {
  LayoutDashboard,
  Package,
  Warehouse,
  BarChart2,
  Settings,
  ListTodo,
  User,
  Wallet,
  Store,
  Sparkles,
  Search,
  Bell,
  ChevronDown,
  Check,
  Plus,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LogoutButton } from '@/components/logout-button';
import { apiFetch } from '@/lib/apiFetch';
import { cn } from '@/lib/utils';
import { useAiChat } from '@/components/ai/ai-chat-context';
import {
  getStoredAccountId,
  getStoredAccountName,
  setStoredAccount,
  resolveActiveAccount,
  ACTIVE_ACCOUNT_CHANGED_EVENT,
  Account,
} from '@/lib/account';

export const navItems = [
  { href: '/dashboard', icon: LayoutDashboard, label: 'Dashboard', group: 'MAIN', pinned: true },
  { href: '/marketplace', icon: Store, label: 'Sales Channels', group: 'OPERATIONS', pinned: true },
  { href: '/tasks', icon: ListTodo, label: 'Tasks', group: 'OPERATIONS', pinned: false },
  { href: '/products', icon: Package, label: 'Products', group: 'CATALOG', pinned: false },
  { href: '/inventory', icon: Warehouse, label: 'Inventory', group: 'CATALOG', pinned: false },
  { href: '/finance', icon: Wallet, label: 'Finance', group: 'FINANCE', pinned: false },
  { href: '/analytics', icon: BarChart2, label: 'Reports', group: 'SECONDARY', pinned: false },
  { href: '/profile', icon: User, label: 'Profile', group: 'SECONDARY', pinned: true },
  { href: '/settings', icon: Settings, label: 'Settings', group: 'SECONDARY', pinned: true },
];

/**
 * Finexy top pill navigation (desktop). Replaces the old left sidebar +
 * top navbar; all logic is preserved: sidebar_config visibility + pinned
 * items + 'sidebar-config-updated', active-route detection, account
 * switcher, global search, AI Copilot trigger, sign-out.
 */
export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const { isOpen: isAiOpen, toggleChat: toggleAiChat } = useAiChat();

  const [sidebarConfig, setSidebarConfig] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [activeAccount, setActiveAccount] = useState<{ id: string; name: string }>({
    id: '',
    name: 'Rehanza',
  });
  const [availableAccounts, setAvailableAccounts] = useState<Account[]>([]);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);

  // Profile photo for the avatar (falls back to initial letter).
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch('/api/users/me');
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json?.success && json.data?.photo) {
          setProfilePhoto(json.data.photo);
        }
      } catch {
        // Avatar keeps the initial-letter fallback.
      }
    })();
    const handleProfileUpdate = (e: Event) => {
      const detail = (e as CustomEvent<{ photo?: string | null }>).detail;
      if (detail && 'photo' in detail) setProfilePhoto(detail.photo ?? null);
    };
    window.addEventListener('profile-updated', handleProfileUpdate);
    return () => {
      cancelled = true;
      window.removeEventListener('profile-updated', handleProfileUpdate);
    };
  }, []);

  useEffect(() => {
    async function fetchInitialData() {
      try {
        const settingsRes = await apiFetch('/api/settings');
        const settingsJson = await settingsRes.json();
        if (settingsJson.sidebar_config) {
          setSidebarConfig(settingsJson.sidebar_config);
        }
      } catch (error) {
        console.error('Navigation initialization failed:', error);
      }
    }
    fetchInitialData();
    const handleSettingsUpdate = () => fetchInitialData();
    window.addEventListener('sidebar-config-updated', handleSettingsUpdate);
    return () => window.removeEventListener('sidebar-config-updated', handleSettingsUpdate);
  }, []);

  useEffect(() => {
    const loadAccount = async () => {
      const storedId = getStoredAccountId();
      const storedName = getStoredAccountName();
      if (storedId && storedName) {
        setActiveAccount({ id: storedId, name: storedName });
      } else {
        const resolved = await resolveActiveAccount();
        if (resolved) setActiveAccount({ id: resolved.id, name: resolved.name });
      }
      try {
        const res = await fetch('/api/accounts');
        if (res.ok) {
          const json = await res.json();
          if (json.success && Array.isArray(json.data)) setAvailableAccounts(json.data);
        }
      } catch {
        // ignore
      }
    };
    loadAccount();
    const handleAccountChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ id: string; name?: string }>;
      if (customEvent.detail) {
        setActiveAccount({ id: customEvent.detail.id, name: customEvent.detail.name || 'Account' });
      }
    };
    window.addEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
    return () => window.removeEventListener(ACTIVE_ACCOUNT_CHANGED_EVENT, handleAccountChange);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    router.push(`/website?search=${encodeURIComponent(q)}`);
  };

  const userName = session?.user?.name ?? 'User';
  const userRole = (session?.user as { role?: string } | undefined)?.role || 'Member';
  const firstLetter = userName.charAt(0).toUpperCase();
  const currentPath = pathname ?? '';

  // Sales Channels covers the Store pages; Finance covers its tab pages.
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

  const visibleNavItems = navItems.filter(
    (item) =>
      item.pinned ||
      (sidebarConfig[item.href] !== false &&
        !(item.href === '/finance' && sidebarConfig['/payments'] === false))
  );
  const primaryNavItems = visibleNavItems.filter((item) => item.group !== 'SECONDARY');
  const secondaryNavItems = visibleNavItems.filter((item) => item.group === 'SECONDARY');

  return (
    <header className="sticky top-0 z-40 hidden md:block px-4 pt-4 lg:px-8">
      <div className="mx-auto flex max-w-[1600px] items-center gap-3 rounded-full border border-border bg-card/95 py-2 pl-4 pr-2 shadow-[0_1px_2px_rgba(16,16,16,0.04),0_12px_32px_rgba(16,16,16,0.06)] backdrop-blur-xl">
        {/* Logo */}
        <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5" title="Rehanza Hub">
          <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-primary/10">
            <Image src="/images/favicon.png" alt="Rehanza Hub" width={36} height={36} className="h-full w-full object-contain p-1" />
          </span>
          <span className="hidden font-headline text-base font-black tracking-tight text-foreground xl:block">
            Rehanza
          </span>
          <span className="hidden h-2 w-2 rounded-full bg-emerald-500 animate-pulse xl:block" title="Live Sync: Online" />
        </Link>

        {/* Pill navigation */}
        <nav className="mx-auto flex items-center gap-1 rounded-full bg-muted/70 p-1" aria-label="Primary">
          {primaryNavItems.map((item) => {
            const isActive = isItemActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={item.label}
                className={cn(
                  'flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-[13px] font-bold transition-all duration-200 lg:px-4',
                  isActive
                    ? 'bg-foreground text-background shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                <item.icon className="h-4 w-4 shrink-0 lg:hidden 2xl:block" />
                <span className="hidden lg:inline">{item.label}</span>
                <span className="lg:hidden">{item.label.split(' ')[0]}</span>
              </Link>
            );
          })}
        </nav>

        {/* Search */}
        <form onSubmit={handleSearchSubmit} className="relative hidden shrink-0 2xl:block">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search orders..."
            className="seller-input h-10 w-44 rounded-full pl-10 pr-4 text-xs font-medium"
          />
        </form>

        {/* AI Copilot */}
        <button
          type="button"
          onClick={toggleAiChat}
          title="Open Rehanza AI Business Copilot"
          aria-label="Open Rehanza AI Business Copilot"
          aria-expanded={isAiOpen}
          className={cn(
            'flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-xs font-black uppercase tracking-wider transition-all active:scale-95',
            isAiOpen
              ? 'bg-primary text-primary-foreground shadow-[0_8px_20px_rgba(255,90,31,0.35)]'
              : 'bg-primary/10 text-primary hover:bg-primary/15'
          )}
        >
          <Sparkles className="h-4 w-4" />
          <span className="hidden xl:inline">Copilot</span>
        </button>

        {/* Notifications -> Tasks */}
        <button
          type="button"
          onClick={() => router.push('/tasks')}
          title="Notifications & Tasks"
          className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <Bell className="h-[18px] w-[18px]" />
          <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary ring-2 ring-card" />
        </button>

        {/* Secondary: Reports / Profile / Settings */}
        {secondaryNavItems.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            title={item.label}
            aria-label={item.label}
            className={cn(
              'hidden h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors lg:flex',
              isItemActive(item.href)
                ? 'bg-foreground text-background'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            <item.icon className="h-[18px] w-[18px]" />
          </Link>
        ))}

        {/* Account switcher */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-10 shrink-0 gap-1.5 rounded-full bg-muted/70 px-3 text-xs font-bold hover:bg-muted">
              <Store className="h-3.5 w-3.5 text-primary" />
              <span className="max-w-[110px] truncate">{activeAccount.name}</span>
              <ChevronDown className="h-3 w-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1">
            <DropdownMenuLabel className="px-2 py-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Switch Account
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {availableAccounts.length > 0 ? (
              availableAccounts.map((acc) => {
                const isSelected = acc.id === activeAccount.id;
                return (
                  <DropdownMenuItem
                    key={acc.id}
                    onClick={() => {
                      setStoredAccount(acc);
                      setActiveAccount(acc);
                    }}
                    className={cn(
                      'flex cursor-pointer items-center justify-between rounded-xl px-2.5 py-2 text-xs',
                      isSelected ? 'bg-primary/10 font-bold text-primary' : 'text-foreground'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <Store className="h-3.5 w-3.5 text-muted-foreground" />
                      {acc.name}
                    </span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-primary" />}
                  </DropdownMenuItem>
                );
              })
            ) : (
              <DropdownMenuItem
                onClick={() => {
                  const def = { id: '1323beea-04db-4d44-a1ca-3ab7a1556f09', name: 'Rehanza' };
                  setStoredAccount(def);
                  setActiveAccount(def);
                }}
                className="rounded-xl bg-primary/10 px-2.5 py-2 text-xs font-bold text-primary"
              >
                <span>Rehanza (Primary)</span>
                <Check className="ml-auto h-3.5 w-3.5" />
              </DropdownMenuItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* New Order */}
        <Link
          href="/website"
          title="Open Rehanza Store orders"
          className="hidden h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-black text-primary-foreground shadow-[0_8px_20px_rgba(255,90,31,0.30)] transition-all hover:bg-primary/90 active:scale-95 xl:flex"
        >
          <Plus className="h-4 w-4" />
          New Order
        </Link>

        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button type="button" className="flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-2 transition-colors hover:bg-muted" title={userName}>
              <Avatar className="h-9 w-9">
                {profilePhoto ? (
                  <AvatarImage src={profilePhoto} alt={userName} className="object-cover" />
                ) : null}
                <AvatarFallback className="bg-foreground text-xs font-black text-background">
                  {firstLetter}
                </AvatarFallback>
              </Avatar>
              <span className="hidden max-w-[120px] flex-col text-left leading-tight 2xl:flex">
                <span className="truncate text-xs font-black text-foreground">{userName}</span>
                <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {userRole}
                </span>
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-muted-foreground 2xl:block" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52 rounded-2xl p-1">
            <DropdownMenuLabel className="px-2 py-1.5">
              <span className="block truncate text-sm font-black text-foreground">{userName}</span>
              <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                {userRole}
              </span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {secondaryNavItems.map((item) => (
              <DropdownMenuItem key={item.href} asChild className="cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold lg:hidden">
                <Link href={item.href} className="flex items-center gap-2">
                  <item.icon className="h-3.5 w-3.5 text-muted-foreground" />
                  {item.label}
                </Link>
              </DropdownMenuItem>
            ))}
            <div className="px-1 py-0.5">
              <LogoutButton />
            </div>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
