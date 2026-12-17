'use client';

/**
 * Products page — redesigned 16 Dec 2026 (owner order).
 * Platform-wise tabs (Meesho / Flipkart / Amazon / Myntra), account-wise
 * (Rehanza Shop / Rehanza Lifestyle), SKU-wise listings.
 * Only 3 product types: Water Steel Bottles, Manual Hand Juicers, Makhana.
 * Data: /api/products/listings (cross-account).
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Package,
  Search,
  Plus,
  Upload,
  Trash2,
  Pencil,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '@/lib/apiFetch';
import { formatINR } from '@/lib/format';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';

const PLATFORMS = ['All', 'Meesho', 'Flipkart', 'Amazon', 'Myntra'] as const;
const TYPES = [
  { key: 'all', label: 'All Products' },
  { key: 'bottle', label: 'Water Steel Bottles' },
  { key: 'juicer', label: 'Manual Hand Juicers' },
  { key: 'makhana', label: 'Makhana' },
] as const;
const TYPE_LABEL: Record<string, string> = {
  bottle: 'Steel Bottle',
  juicer: 'Hand Juicer',
  makhana: 'Makhana',
};

interface Listing {
  id: string;
  accountId: string;
  shopKey: string | null;
  shopLabel: string;
  shopEmail: string | null;
  sku: string;
  title: string | null;
  platform: string;
  productType: string;
  variant: string | null;
  price: number | null;
  mrp: number | null;
  stock: number | null;
  listingStatus: string | null;
  listingUrl: string | null;
  imageUrl: string | null;
}

interface Counts {
  total: number;
  byPlatform: Record<string, number>;
  byType: Record<string, number>;
  byShop: Record<string, number>;
}

const emptyForm = {
  id: '',
  platform: 'Meesho',
  account: 'lifestyle',
  productType: 'bottle',
  sku: '',
  title: '',
  variant: '',
  price: '',
  mrp: '',
  stock: '',
  status: 'Active',
  listingUrl: '',
  imageUrl: '',
};

function Pill({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition-all',
        active
          ? 'bg-[#111111] text-white shadow-lg shadow-black/15'
          : 'bg-white text-neutral-700 border border-neutral-200 hover:border-neutral-400',
      )}
    >
      {children}
    </button>
  );
}

export default function ProductsPage() {
  const { toast } = useToast();
  const [listings, setListings] = useState<Listing[]>([]);
  const [counts, setCounts] = useState<Counts | null>(null); // null = abhi load ho raha, 0 flash nahi
  const [loading, setLoading] = useState(true);
  const [platform, setPlatform] = useState<string>('All');
  const [account, setAccount] = useState<string>('all');
  const [type, setType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Listing | null>(null);
  const [purgeOpen, setPurgeOpen] = useState(false);
  const [purgeCounts, setPurgeCounts] = useState<any>(null);
  const [purging, setPurging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (platform !== 'All') params.set('platform', platform);
      if (account !== 'all') params.set('account', account);
      if (type !== 'all') params.set('type', type);
      if (search.trim()) params.set('search', search.trim());
      const res = await apiFetch(`/api/products/listings?${params.toString()}`);
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Failed to load listings');
      setListings(json.listings || []);
      setCounts(json.counts || { total: 0, byPlatform: {}, byType: {}, byShop: {} });
    } catch (e: any) {
      toast({ title: 'Products load nahi hue', description: e.message, variant: 'destructive' });
    } finally {
      setLoading(false);
    }
  }, [platform, account, type, search, toast]);

  useEffect(() => {
    const t = setTimeout(load, search ? 350 : 0);
    return () => clearTimeout(t);
  }, [load, search]);

  const openAdd = () => {
    setForm({
      ...emptyForm,
      platform: platform === 'All' ? 'Meesho' : platform,
      account: account === 'all' ? 'lifestyle' : account,
      productType: type === 'all' ? 'bottle' : type,
    });
    setFormOpen(true);
  };

  const openEdit = (l: Listing) => {
    setForm({
      id: l.id,
      platform: l.platform,
      account: l.shopKey || 'shop',
      productType: l.productType,
      sku: l.sku,
      title: l.title || '',
      variant: l.variant || '',
      price: l.price == null ? '' : String(l.price),
      mrp: l.mrp == null ? '' : String(l.mrp),
      stock: l.stock == null ? '' : String(l.stock),
      status: l.listingStatus || 'Active',
      listingUrl: l.listingUrl || '',
      imageUrl: l.imageUrl || '',
    });
    setFormOpen(true);
  };

  const save = async () => {
    if (!form.sku.trim()) {
      toast({ title: 'SKU zaruri hai', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      const payload = {
        id: form.id || undefined,
        platform: form.platform,
        account: form.account,
        productType: form.productType,
        sku: form.sku.trim(),
        title: form.title.trim() || undefined,
        variant: form.variant.trim() || undefined,
        price: form.price === '' ? null : Number(form.price),
        mrp: form.mrp === '' ? null : Number(form.mrp),
        stock: form.stock === '' ? null : Number(form.stock),
        status: form.status,
        listingUrl: form.listingUrl.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
      };
      const res = await apiFetch('/api/products/listings', {
        method: form.id ? 'PUT' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Save failed');
      toast({ title: form.id ? 'Listing update ho gayi' : 'Listing add ho gayi' });
      setFormOpen(false);
      load();
    } catch (e: any) {
      toast({ title: 'Save nahi hua', description: e.message, variant: 'destructive' });
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    try {
      const res = await apiFetch(`/api/products/listings?id=${deleteTarget.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Delete failed');
      toast({ title: 'Listing delete ho gayi' });
      setDeleteTarget(null);
      load();
    } catch (e: any) {
      toast({ title: 'Delete nahi hua', description: e.message, variant: 'destructive' });
    }
  };

  const importFile = async (file: File) => {
    setImporting(true);
    try {
      const parsed = JSON.parse(await file.text());
      const items = Array.isArray(parsed) ? parsed : parsed?.listings;
      if (!Array.isArray(items) || items.length === 0) {
        throw new Error('File me listings nahi mili — format { listings: [...] } hona chahiye');
      }
      const res = await apiFetch('/api/products/listings/import', {
        method: 'POST',
        body: JSON.stringify({ listings: items }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Import failed');
      toast({
        title: `Import complete: ${json.created} naye, ${json.updated} update`,
        description: json.errors?.length ? `${json.errors.length} rows me error — pehla: ${json.errors[0].sku || ''} ${json.errors[0].error}` : undefined,
      });
      load();
    } catch (e: any) {
      toast({ title: 'Import nahi hua', description: e.message, variant: 'destructive' });
    } finally {
      setImporting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const openPurge = async () => {
    setPurgeCounts(null);
    setPurgeOpen(true);
    try {
      const res = await apiFetch('/api/products/listings/purge');
      const json = await res.json();
      if (json.success) setPurgeCounts(json.counts);
    } catch { /* counts stay null, dialog shows loading */ }
  };

  const runPurge = async () => {
    setPurging(true);
    try {
      const res = await apiFetch('/api/products/listings/purge', {
        method: 'POST',
        body: JSON.stringify({ confirm: 'DELETE_OLD_PRODUCTS', includeMainProducts: true }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.message || 'Purge failed');
      toast({ title: `Purane products delete: ${json.deletedOldSkus} SKUs` });
      setPurgeOpen(false);
      load();
    } catch (e: any) {
      toast({ title: 'Delete nahi hua', description: e.message, variant: 'destructive' });
    } finally {
      setPurging(false);
    }
  };

  const field = (label: string, node: React.ReactNode) => (
    <label className="block space-y-1">
      <span className="text-xs font-semibold text-neutral-500">{label}</span>
      {node}
    </label>
  );
  const selectCls =
    'w-full rounded-full border border-neutral-200 bg-white px-4 py-2 text-sm font-medium outline-none focus:border-neutral-900';

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black tracking-tight">Products</h1>
          <p className="text-sm text-neutral-500">
            Platform-wise listings · {counts ? counts.total : '…'} total · Bottles, Hand Juicers, Makhana
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            onChange={(e) => e.target.files?.[0] && importFile(e.target.files[0])}
          />
          <Button variant="outline" className="rounded-full" onClick={openPurge}>
            <Trash2 className="mr-2 h-4 w-4" /> Purane Delete
          </Button>
          <Button
            variant="outline"
            className="rounded-full"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            {importing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Upload className="mr-2 h-4 w-4" />}
            Import JSON
          </Button>
          <Button className="rounded-full bg-[#ff5a1f] text-white hover:bg-[#e64d15]" onClick={openAdd}>
            <Plus className="mr-2 h-4 w-4" /> Add Listing
          </Button>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {PLATFORMS.map((p) => (
          <Pill key={p} active={platform === p} onClick={() => setPlatform(p)}>
            {p}
            <span className={cn('ml-2 text-xs', platform === p ? 'text-white/70' : 'text-neutral-400')}>
              {counts ? (p === 'All' ? counts.total : counts.byPlatform[p] || 0) : '…'}
            </span>
          </Pill>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Pill active={account === 'all'} onClick={() => setAccount('all')}>Dono Account</Pill>
        <Pill active={account === 'shop'} onClick={() => setAccount('shop')}>
          Rehanza Shop <span className="ml-1 text-xs opacity-60">{counts ? counts.byShop.shop || 0 : '…'}</span>
        </Pill>
        <Pill active={account === 'lifestyle'} onClick={() => setAccount('lifestyle')}>
          Rehanza Lifestyle <span className="ml-1 text-xs opacity-60">{counts ? counts.byShop.lifestyle || 0 : '…'}</span>
        </Pill>
        <span className="mx-1 hidden h-6 w-px bg-neutral-200 sm:block" />
        {TYPES.map((t) => (
          <Pill key={t.key} active={type === t.key} onClick={() => setType(t.key)}>
            {t.label}
            {t.key !== 'all' && (
              <span className="ml-1 text-xs opacity-60">{counts ? counts.byType[t.key] || 0 : '…'}</span>
            )}
          </Pill>
        ))}
        <div className="relative ml-auto w-full sm:w-64">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="SKU ya title search…"
            className="rounded-full pl-9"
          />
        </div>
      </div>

      {loading && listings.length === 0 ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <Skeleton key={i} className="h-36 rounded-3xl" />
          ))}
        </div>
      ) : listings.length === 0 ? (
        <Card className="rounded-3xl p-10 text-center">
          <Package className="mx-auto mb-3 h-10 w-10 text-neutral-300" />
          <p className="font-bold">Is filter me koi listing nahi hai</p>
          <p className="mt-1 text-sm text-neutral-500">
            Seller panel se fetch karke Import JSON karein, ya Add Listing se ek-ek add karein.
            Sirf Bottles, Hand Juicers aur Makhana add honge.
          </p>
        </Card>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {listings.map((l) => (
            <Card key={l.id} className="flex flex-col rounded-3xl p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap gap-1">
                  <Badge className="rounded-full bg-[#111111] text-white">{l.platform}</Badge>
                  <Badge variant="secondary" className="rounded-full">{TYPE_LABEL[l.productType] || l.productType}</Badge>
                  {l.variant && <Badge variant="outline" className="rounded-full">{l.variant}</Badge>}
                </div>
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold',
                    (l.listingStatus || 'Active').toLowerCase() === 'active'
                      ? 'bg-green-100 text-green-700'
                      : 'bg-neutral-100 text-neutral-500',
                  )}
                >
                  {l.listingStatus || 'Active'}
                </span>
              </div>

              {l.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={l.imageUrl}
                  alt={l.title || l.sku}
                  className="mt-3 h-32 w-full rounded-2xl object-cover"
                  loading="lazy"
                />
              )}

              <p className="mt-3 line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-snug">
                {l.title || l.sku}
              </p>
              <p className="mt-1 text-xs text-neutral-500">
                SKU: <span className="font-mono font-semibold text-neutral-700">{l.sku}</span>
              </p>
              <p className="text-xs text-neutral-500">
                {l.shopLabel}
                {l.shopEmail ? ` · ${l.shopEmail}` : ''}
              </p>

              <div className="mt-3 flex items-end justify-between">
                <div>
                  <p className="text-lg font-black">
                    {l.price == null ? '—' : formatINR(l.price)}
                  </p>
                  {l.mrp != null && (
                    <p className="text-xs text-neutral-400 line-through">MRP {formatINR(l.mrp)}</p>
                  )}
                </div>
                <p className="text-xs font-semibold text-neutral-500">
                  Stock: {l.stock == null ? '—' : l.stock}
                </p>
              </div>

              <div className="mt-4 flex gap-2 border-t border-neutral-100 pt-3">
                {l.listingUrl && (
                  <a
                    href={l.listingUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-semibold hover:border-neutral-900"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Listing
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => openEdit(l)}
                  className="inline-flex items-center gap-1 rounded-full border border-neutral-200 px-3 py-1.5 text-xs font-semibold hover:border-neutral-900"
                >
                  <Pencil className="h-3.5 w-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(l)}
                  className="ml-auto inline-flex items-center gap-1 rounded-full border border-red-100 px-3 py-1.5 text-xs font-semibold text-red-600 hover:border-red-300"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-3xl sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{form.id ? 'Listing Edit' : 'Listing Add'} — Bottles / Juicers / Makhana</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3">
            {field('Platform', (
              <select className={selectCls} value={form.platform}
                onChange={(e) => setForm({ ...form, platform: e.target.value })}>
                {PLATFORMS.slice(1).map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            ))}
            {field('Account', (
              <select className={selectCls} value={form.account}
                onChange={(e) => setForm({ ...form, account: e.target.value })}>
                <option value="shop">Rehanza Shop</option>
                <option value="lifestyle">Rehanza Lifestyle</option>
              </select>
            ))}
            {field('Product Type', (
              <select className={selectCls} value={form.productType}
                onChange={(e) => setForm({ ...form, productType: e.target.value })}>
                <option value="bottle">Water Steel Bottles</option>
                <option value="juicer">Manual Hand Juicers</option>
                <option value="makhana">Makhana</option>
              </select>
            ))}
            {field('Status', (
              <select className={selectCls} value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option>Active</option>
                <option>Inactive</option>
                <option>Out of Stock</option>
              </select>
            ))}
            {field('SKU *', (
              <Input className="rounded-full" value={form.sku}
                onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="MK-250G" />
            ))}
            {field('Variant', (
              <Input className="rounded-full" value={form.variant}
                onChange={(e) => setForm({ ...form, variant: e.target.value })} placeholder="250g / 1 Litre" />
            ))}
            <div className="col-span-2">
              {field('Title', (
                <Input className="rounded-full" value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Listing title" />
              ))}
            </div>
            {field('Price (₹)', (
              <Input className="rounded-full" type="number" value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })} />
            ))}
            {field('MRP (₹)', (
              <Input className="rounded-full" type="number" value={form.mrp}
                onChange={(e) => setForm({ ...form, mrp: e.target.value })} />
            ))}
            {field('Stock', (
              <Input className="rounded-full" type="number" value={form.stock}
                onChange={(e) => setForm({ ...form, stock: e.target.value })} />
            ))}
            {field('Listing URL', (
              <Input className="rounded-full" value={form.listingUrl}
                onChange={(e) => setForm({ ...form, listingUrl: e.target.value })} placeholder="https://…" />
            ))}
            <div className="col-span-2">
              {field('Image URL', (
                <Input className="rounded-full" value={form.imageUrl}
                  onChange={(e) => setForm({ ...form, imageUrl: e.target.value })} placeholder="https://…" />
              ))}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" className="rounded-full" onClick={() => setFormOpen(false)}>Cancel</Button>
            <Button className="rounded-full bg-[#111111] text-white" disabled={saving} onClick={save}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {form.id ? 'Update' : 'Add'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteTarget} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Listing delete karein?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.platform} · {deleteTarget?.sku} · {deleteTarget?.shopLabel} — ye CRM se
              delete hogi, seller panel ki listing par asar nahi padega.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction className="rounded-full bg-red-600 text-white" onClick={remove}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={purgeOpen} onOpenChange={setPurgeOpen}>
        <AlertDialogContent className="rounded-3xl">
          <AlertDialogHeader>
            <AlertDialogTitle>Purane sare products delete karein?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-1 text-sm">
                {purgeCounts ? (
                  <>
                    <p>Purane SKUs delete honge: <b>{purgeCounts.oldSkus}</b></p>
                    <p>Main products (purani grouping) delete honge: <b>{purgeCounts.mainProducts}</b></p>
                    <p>Nayi listings (Bottles/Juicers/Makhana) safe rahengi: <b>{purgeCounts.newListings}</b></p>
                    <p className="text-neutral-500">
                      Legacy pricing table ({purgeCounts.allProducts} rows) inventory ke liye
                      chhua nahi jayega.
                    </p>
                  </>
                ) : (
                  <p>Count load ho raha hai…</p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="rounded-full">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="rounded-full bg-red-600 text-white"
              disabled={!purgeCounts || purging}
              onClick={(e) => { e.preventDefault(); runPurge(); }}
            >
              {purging && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Haan, purane delete karo
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
