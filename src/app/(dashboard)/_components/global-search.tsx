'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Package, Search, ShoppingCart, Store } from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { cn } from '@/lib/utils';

interface SearchItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
}
interface SearchGroup {
  type: string;
  label: string;
  items: SearchItem[];
}

const GROUP_ICON: Record<string, React.ComponentType<{ className?: string }>> = {
  'marketplace-orders': ShoppingCart,
  listings: Package,
  'website-orders': Store,
};

/**
 * Global header search: marketplace orders + product listings +
 * website orders, with a results dropdown that navigates to the
 * matching page pre-filtered. Same pill design as before.
 */
export function GlobalSearch({
  formClassName,
  inputClassName,
}: {
  formClassName?: string;
  inputClassName?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState<SearchGroup[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const requestId = useRef(0);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setGroups([]);
      setSearched(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      try {
        const res = await apiFetch(`/api/search?q=${encodeURIComponent(q)}`);
        const json = await res.json();
        if (id !== requestId.current) return;
        setGroups(Array.isArray(json.groups) ? json.groups : []);
        setSearched(true);
        setOpen(true);
      } catch {
        if (id !== requestId.current) return;
        setGroups([]);
        setSearched(true);
        setOpen(true);
      } finally {
        if (id === requestId.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, []);

  const firstHref = groups[0]?.items[0]?.href;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (firstHref) {
      setOpen(false);
      router.push(firstHref);
    }
  };

  return (
    <div ref={containerRef} className={cn('relative', formClassName)}>
      <form onSubmit={handleSubmit} className="relative" role="search">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => {
            if (searched) setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setOpen(false);
          }}
          placeholder="Search orders, products..."
          aria-label="Search orders and products"
          className={inputClassName}
        />
        <button
          type="submit"
          title="Search"
          aria-label="Search"
          className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full text-foreground transition-colors hover:bg-muted"
        >
          {loading ? (
            <Loader2 className="h-[18px] w-[18px] animate-spin" />
          ) : (
            <Search className="h-[18px] w-[18px]" />
          )}
        </button>
      </form>

      {open && query.trim().length >= 2 && (
        <div className="absolute right-0 top-full z-[70] mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-[1.25rem] border border-border bg-card p-2 shadow-[0_16px_40px_rgba(16,16,16,0.16)]">
          {loading && groups.length === 0 ? (
            <p className="flex items-center gap-2 px-2 py-3 text-xs font-semibold text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Searching...
            </p>
          ) : groups.length === 0 ? (
            <p className="px-2 py-3 text-xs font-semibold text-muted-foreground">
              No results for “{query.trim()}”.
            </p>
          ) : (
            <div className="max-h-[70vh] overflow-y-auto">
              {groups.map((group) => {
                const Icon = GROUP_ICON[group.type] || Search;
                return (
                  <div key={group.type} className="py-1">
                    <p className="px-2 pb-1 text-[10px] font-black uppercase tracking-wider text-muted-foreground">
                      {group.label}
                    </p>
                    {group.items.map((item) => (
                      <Link
                        key={item.id}
                        href={item.href}
                        onClick={() => setOpen(false)}
                        className="flex items-start gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-muted"
                      >
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                          <Icon className="h-3.5 w-3.5" />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-bold text-foreground">
                            {item.title}
                          </span>
                          <span className="block truncate text-[11px] font-semibold text-muted-foreground">
                            {item.subtitle}
                          </span>
                        </span>
                      </Link>
                    ))}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
