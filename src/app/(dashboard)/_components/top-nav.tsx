'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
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
  RefreshCw,
  CircleHelp,
  LogOut,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { LogoutButton } from '@/components/logout-button';
import { MobileHeader } from './mobile-header';
import { isNavItemActive } from './nav-active';
import { useGlidePill, glidePillClass } from './glide-pill';
import { MobileBottomNav } from './mobile-bottom-nav';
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
 * Finexy app shell (reference-matched): the whole app sits in ONE white
 * rounded container on a gray canvas. Header: logo + brand left, text pill
 * nav center (active = black pill), right = Copilot, account pill, circle
 * icon group (search / refresh / bell) and the profile chip. Left: narrow
 * icon rail (active = black circle), help + logout at the bottom.
 * All logic preserved: sidebar_config visibility + pinned items +
 * 'sidebar-config-updated', active-route detection, account switcher,
 * global search, AI Copilot trigger, profile photo, sign-out.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session } = useSession();
  const { isOpen: isAiOpen, toggleChat: toggleAiChat } = useAiChat();

  const [sidebarConfig, setSidebarConfig] = useState<Record<string, boolean>>({});
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [activeAccount, setActiveAccount] = useState<{ id: string; name: string }>({
    id: '',
    name: 'Rehanza',
  });
  const [availableAccounts, setAvailableAccounts] = useState<Account[]>([]);
  const [profilePhoto, setProfilePhoto] = useState<string | null>(null);
  const [photoKnown, setPhotoKnown] = useState(false);
  const [pendingTasks, setPendingTasks] = useState<{ id: string; task_name: string; task_date: string }[] | null>(null);
  const loadPendingTasks = async () => {
    try {
      const res = await apiFetch('/api/tasks?status=Pending&pageSize=5');
      const json = await res.json();
      setPendingTasks(Array.isArray(json?.data) ? json.data : []);
    } catch { setPendingTasks([]); }
  };

  // Profile photo for the avatar (falls back to initial letter).
  useEffect(() => {
    let cancelled = false;
    // Cached photo pehle dikhao taaki letter flash na ho.
    try {
      const cached = sessionStorage.getItem('profile_photo');
      if (cached) { setProfilePhoto(cached); setPhotoKnown(true); }
    } catch { /* ignore */ }
    (async () => {
      try {
        const res = await apiFetch('/api/users/me');
        if (!res.ok) { if (!cancelled) setPhotoKnown(true); return; }
        const json = await res.json();
        if (!cancelled && json?.success) {
          const photo = json.data?.photo ?? null;
          setProfilePhoto(photo);
          try {
            if (photo) sessionStorage.setItem('profile_photo', photo);
            else sessionStorage.removeItem('profile_photo');
          } catch { /* ignore */ }
        }
      } catch {
        // Avatar keeps the initial-letter fallback.
      } finally {
        if (!cancelled) setPhotoKnown(true);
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

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    router.push(`/website?search=${encodeURIComponent(q)}`);
  };

  const userName = session?.user?.name ?? 'User';
  const userEmail = session?.user?.email ?? '';
  const userRole = (session?.user as { role?: string } | undefined)?.role || 'Member';
  const firstLetter = userName.charAt(0).toUpperCase();
  const currentPath = pathname ?? '';

  // Shared matcher (nav-active.ts): Sales Channels covers the Store pages,
  // Finance covers its tab pages, everything else exact-or-nested.
  const isItemActive = (href: string) => isNavItemActive(href, currentPath);
  const isProfileActive = isItemActive('/profile');

  const visibleNavItems = navItems.filter(
    (item) =>
      item.pinned ||
      (sidebarConfig[item.href] !== false &&
        !(item.href === '/finance' && sidebarConfig['/payments'] === false))
  );
  const primaryNavItems = visibleNavItems.filter((item) => item.group !== 'SECONDARY');
  const headerActiveIndex = primaryNavItems.findIndex((item) => isItemActive(item.href));
  const headerGlide = useGlidePill(headerActiveIndex, [primaryNavItems.length]);
  const secondaryNavItems = visibleNavItems.filter((item) => item.group === 'SECONDARY');
  // Rail: primary items + Reports + Settings (Profile lives in the header chip).
  const railItems = visibleNavItems.filter((item) => item.href !== '/profile');

  const railButtonClass = (isActive: boolean) =>
    cn(
      'flex h-10 w-10 items-center justify-center rounded-full transition-all duration-200',
      isActive
        ? 'bg-foreground text-background shadow-sm'
        : 'text-muted-foreground hover:bg-muted hover:text-foreground'
    );

  return (
    <div className="dashboard-shell flex min-h-screen w-full flex-col bg-[#e9e9eb] dark:bg-background md:h-dvh md:overflow-hidden md:p-4 lg:p-5">
      <div className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col md:min-h-0">
        {/* ===== Header: one white rounded-full pill bar (reference) ===== */}
        <header className="mb-4 hidden shrink-0 items-center gap-3 rounded-full bg-card py-2 pl-4 pr-2 shadow-[0_1px_2px_rgba(16,16,16,0.04),0_16px_40px_rgba(16,16,16,0.08)] md:flex lg:pl-5">
          {/* Logo + brand */}
          <Link href="/dashboard" className="flex shrink-0 items-center gap-2.5" title="Rehanza Hub">
            <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-primary">
              <Image src="/images/favicon.png" alt="Rehanza Hub" width={36} height={36} className="h-full w-full object-contain p-1 brightness-0 invert" />
            </span>
            <span className="font-headline text-[17px] font-black tracking-tight text-foreground">
              Rehanza
            </span>
            <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" title="Live Sync: Online" />
          </Link>

          {/* Center text pill nav — active = black pill (reference) */}
          <nav ref={headerGlide.containerRef as any} className="relative mx-auto flex items-center gap-0.5" aria-label="Primary">
            <span aria-hidden className={glidePillClass} style={headerGlide.pillStyle} />
            {primaryNavItems.map((item, i) => {
              const isActive = isItemActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  ref={headerGlide.setItemRef(i) as any}
                  title={item.label}
                  aria-current={isActive ? 'page' : undefined}
                  className={cn(
                    'relative z-10 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors duration-200 lg:px-4',
                    isActive
                      ? 'text-background delay-100'
                      : 'text-muted-foreground hover:bg-muted/70 hover:text-foreground'
                  )}
                >
                  <span className="hidden lg:inline">{item.label}</span>
                  <span className="lg:hidden">{item.label.split(' ')[0]}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right cluster */}
          <div className="flex shrink-0 items-center gap-2">
            {/* New Order */}
            <Link
              href="/marketplace"
              title="Open Rehanza Store orders"
              className="hidden h-10 items-center gap-1.5 rounded-full bg-primary px-4 text-xs font-black text-primary-foreground shadow-[0_8px_20px_rgba(255,90,31,0.30)] transition-all hover:bg-primary/90 active:scale-95 2xl:flex"
            >
              <Plus className="h-4 w-4" />
              New Order
            </Link>

            {/* AI Copilot */}
            <button
              type="button"
              onClick={toggleAiChat}
              title="Open Rehanza AI Business Copilot"
              aria-label="Open Rehanza AI Business Copilot"
              aria-expanded={isAiOpen}
              className={cn(
                'flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-xs font-black uppercase tracking-wider transition-all active:scale-95',
                isAiOpen
                  ? 'bg-primary text-primary-foreground shadow-[0_8px_20px_rgba(255,90,31,0.35)]'
                  : 'bg-primary/10 text-primary hover:bg-primary/15'
              )}
            >
              <Sparkles className="h-4 w-4" />
              <span className="hidden shrink-0 xl:inline">Copilot</span>
            </button>

            {/* Account switcher — compact pill, always visible */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title="Switch account"
                  className="flex h-10 items-center gap-1.5 rounded-full bg-muted/50 px-3 text-xs font-bold text-foreground transition-colors hover:bg-muted"
                >
                  <Store className="h-3.5 w-3.5 text-primary" />
                  <span className="hidden max-w-[110px] truncate xl:inline">{activeAccount.name}</span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </button>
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

            {/* Plain icons: search / refresh / bell (reference) */}
            <div className="flex items-center gap-0.5">
              {searchOpen ? (
                <form onSubmit={handleSearchSubmit} className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onBlur={() => {
                      if (!searchQuery.trim()) setSearchOpen(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') setSearchOpen(false);
                    }}
                    placeholder="Search orders..."
                    className="h-9 w-44 rounded-full bg-muted/60 pl-9 pr-3 text-xs font-medium text-foreground outline-none ring-primary/40 focus:ring-2"
                  />
                </form>
              ) : (
                <button
                  type="button"
                  onClick={() => setSearchOpen(true)}
                  title="Search orders"
                  aria-label="Search orders"
                  className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <Search className="h-[18px] w-[18px]" />
                </button>
              )}
              <button
                type="button"
                onClick={() => router.refresh()}
                title="Refresh"
                aria-label="Refresh"
                className="flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <RefreshCw className="h-[18px] w-[18px]" />
              </button>
              <DropdownMenu onOpenChange={(open) => { if (open) loadPendingTasks(); }}>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    title="Notifications"
                    aria-label="Notifications"
                    className="relative flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    <Bell className="h-[18px] w-[18px]" />
                    <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-primary ring-2 ring-card" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-72 rounded-[1.25rem] p-2">
                  <DropdownMenuLabel className="text-xs font-black uppercase tracking-wider">
                    Pending Tasks{pendingTasks ? ` (${pendingTasks.length}${pendingTasks.length === 5 ? '+' : ''})` : ''}
                  </DropdownMenuLabel>
                  {pendingTasks === null ? (
                    <p className="px-2 py-3 text-xs font-semibold text-muted-foreground">Load ho raha hai…</p>
                  ) : pendingTasks.length === 0 ? (
                    <p className="px-2 py-3 text-xs font-semibold text-muted-foreground">Koi pending task nahi 🎉</p>
                  ) : (
                    pendingTasks.map((t) => (
                      <DropdownMenuItem key={t.id} asChild className="rounded-xl">
                        <Link href="/tasks?status=Pending" className="flex flex-col items-start gap-0.5">
                          <span className="text-sm font-bold text-foreground">{t.task_name}</span>
                          {t.task_date && (
                            <span className="text-[11px] font-semibold text-muted-foreground">
                              {new Date(t.task_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                            </span>
                          )}
                        </Link>
                      </DropdownMenuItem>
                    ))
                  )}
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild className="rounded-xl">
                    <Link href="/tasks" className="text-sm font-black text-primary">Tasks dekho →</Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            {/* Profile chip (reference): avatar + name + email + chevron */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  title={userName}
                  aria-current={isProfileActive ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-2.5 rounded-full py-1 pl-1 pr-3 transition-colors',
                    isProfileActive
                      ? 'bg-foreground text-background shadow-sm'
                      : 'bg-muted/50 hover:bg-muted'
                  )}
                >
                  <Avatar className="h-9 w-9">
                    {profilePhoto ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={profilePhoto} alt={userName} className="h-full w-full object-cover" />
                    ) : !photoKnown ? (
                      <span className="block h-full w-full animate-pulse bg-muted" aria-hidden />
                    ) : (
                      <AvatarFallback className="bg-foreground text-xs font-black text-background">
                        {firstLetter}
                      </AvatarFallback>
                    )}
                  </Avatar>
                  <span className="hidden max-w-[150px] flex-col text-left leading-tight xl:flex">
                    <span
                      className={cn(
                        'truncate text-[13px] font-bold',
                        isProfileActive ? 'text-background' : 'text-foreground'
                      )}
                    >
                      {userName}
                    </span>
                    <span
                      className={cn(
                        'truncate text-[11px] font-medium',
                        isProfileActive ? 'text-background/70' : 'text-muted-foreground'
                      )}
                    >
                      {userEmail || userRole}
                    </span>
                  </span>
                  <ChevronDown
                    className={cn(
                      'h-3.5 w-3.5',
                      isProfileActive ? 'text-background/70' : 'text-muted-foreground'
                    )}
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56 rounded-2xl p-1">
                <DropdownMenuLabel className="px-2 py-1.5">
                  <span className="block truncate text-sm font-black text-foreground">{userName}</span>
                  <span className="block truncate text-[11px] font-medium text-muted-foreground">
                    {userEmail || userRole}
                  </span>
                  <span className="block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {userRole}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {secondaryNavItems.map((item) => {
                  const isActive = isItemActive(item.href);
                  return (
                    <DropdownMenuItem
                      key={item.href}
                      asChild
                      className={cn(
                        'cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold',
                        isActive && 'bg-primary/10 text-primary'
                      )}
                    >
                      <Link
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        className="flex items-center gap-2"
                      >
                        <item.icon
                          className={cn('h-3.5 w-3.5', isActive ? 'text-primary' : 'text-muted-foreground')}
                        />
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  );
                })}
                <DropdownMenuItem asChild className="cursor-pointer rounded-xl px-2.5 py-2 text-xs font-bold 2xl:hidden">
                  <Link href="/marketplace" className="flex items-center gap-2">
                    <Plus className="h-3.5 w-3.5 text-muted-foreground" />
                    New Order
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <div className="px-1 py-0.5">
                  <LogoutButton />
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Mobile header (unchanged behavior) */}
        <MobileHeader />

        {/* ===== Rail + content ===== */}
        <div className="flex min-h-0 flex-1 gap-4">
          {/* Left rail: floating white pill bar + separate bottom pill (reference) */}
          <aside
            className="hidden shrink-0 flex-col items-center md:flex"
            aria-label="Quick navigation"
          >
            <div className="flex flex-col items-center gap-1 rounded-full bg-card p-1.5 shadow-[0_1px_2px_rgba(16,16,16,0.04),0_16px_40px_rgba(16,16,16,0.08)]">
              {railItems.map((item) => {
                const isActive = isItemActive(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    title={item.label}
                    aria-label={item.label}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn('group relative', railButtonClass(isActive))}
                  >
                    <item.icon className="h-[18px] w-[18px]" />
                    <span className="pointer-events-none absolute left-full top-1/2 z-[60] ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-[11px] font-bold text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 lg:block">
                      {item.label}
                    </span>
                  </Link>
                );
              })}
            </div>

            {/* Separate bottom pill: help + logout */}
            <div className="mt-auto flex flex-col items-center gap-1 rounded-full bg-card p-1.5 shadow-[0_1px_2px_rgba(16,16,16,0.04),0_16px_40px_rgba(16,16,16,0.08)]">
              <Link
                href="/settings"
                title="Help & Settings"
                aria-label="Help and settings"
                className={cn('group relative', railButtonClass(false))}
              >
                <CircleHelp className="h-[18px] w-[18px]" />
                <span className="pointer-events-none absolute left-full top-1/2 z-[60] ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-[11px] font-bold text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 lg:block">
                  Help
                </span>
              </Link>
              <button
                type="button"
                onClick={() => signOut({ callbackUrl: '/login' })}
                title="Logout"
                aria-label="Logout"
                className="group relative flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition-all duration-200 hover:bg-destructive/10 hover:text-destructive"
              >
                <LogOut className="h-[18px] w-[18px]" />
                <span className="pointer-events-none absolute left-full top-1/2 z-[60] ml-2 hidden -translate-y-1/2 whitespace-nowrap rounded-full bg-foreground px-2.5 py-1 text-[11px] font-bold text-background opacity-0 shadow-lg transition-opacity duration-150 group-hover:opacity-100 lg:block">
                  Logout
                </span>
              </button>
            </div>
          </aside>

          {/* Content on the gray canvas; cards provide the white surfaces */}
          <main className="relative flex min-w-0 flex-1 flex-col md:overflow-y-auto md:pr-1 [scrollbar-width:thin]">
            <div className="w-full flex-1 pb-28 md:pb-2">{children}</div>
          </main>
        </div>

        <MobileBottomNav />
      </div>
    </div>
  );
}
