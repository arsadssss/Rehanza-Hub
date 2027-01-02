'use client';

import { FilterSelect } from "@/components/ui/filter-select";

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/apiFetch';
import { useToast } from '@/hooks/use-toast';
import { PRICING_UPDATED, type PricingPlatform } from '@/lib/pricing-data';
import { Check, Heart, Pencil, Plus, Trash2, X } from 'lucide-react';

const PLATFORMS: PricingPlatform[] = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'];

// Product card image — real product photos from rehanza.in (WordPress uploads,
// 300x300 size, stable URLs). Local webp copy is the onError fallback, so a
// broken image never shows.
const WP = 'https://rehanza.in/wp-content/uploads/2026/11';
function productImage(product: string, variant: string): string {
  const name = `${product} ${variant}`.toLowerCase();
  if (/bottle/.test(name)) return `${WP}/01-hero-pack1-300x300.png`;
  if (/juicer/.test(name)) return `${WP}/mini-green-pack1-hero-300x300.png`;
  return `${WP}/image-01-main-hero-300x300.png`; // makhana / plain / anything else
}
const FALLBACK_IMAGE = '/images/pricing/makhana.webp';

// Display-only English for older Hinglish variant/source/note text stored in the DB.
function en(text: string): string {
  return text
    .replace(/Bina Ads/gi, 'Without Ads')
    .replace(/Nayi listing/gi, 'New listing')
    .replace(/Formula se:/gi, 'Formula:')
    .replace(/Bank me aaya/gi, 'Bank Settlement')
    .replace(/Bank Me Aayega/gi, 'Bank Settlement');
}

interface Entry {
  id: number;
  account: string;
  updatedAt: string | null;
  platform: string;
  product: string;
  variant: string;
  source: string | null;
  pack: string;
  cost: number | null;
  price: number | null;
  mrp: number | null;
  bank: number | null;
  profit: number | null;
  margin: number | null;
  note: string | null;
  sortOrder: number;
}

interface Draft {
  pack: string; cost: string; price: string; mrp: string;
  bank: string; profit: string; margin: string; note: string;
}
const emptyDraft: Draft = { pack: '', cost: '', price: '', mrp: '', bank: '', profit: '', margin: '', note: '' };
const toDraft = (e: Entry): Draft => ({
  pack: e.pack,
  cost: e.cost?.toString() ?? '', price: e.price?.toString() ?? '',
  mrp: e.mrp?.toString() ?? '', bank: e.bank?.toString() ?? '',
  profit: e.profit?.toString() ?? '', margin: e.margin?.toString() ?? '',
  note: e.note ?? '',
});
const numOrNull = (v: string) => (v.trim() === '' ? null : Number(v));
const draftBody = (d: Draft) => ({
  pack: d.pack.trim(), cost: numOrNull(d.cost), price: numOrNull(d.price),
  mrp: numOrNull(d.mrp), bank: numOrNull(d.bank), profit: numOrNull(d.profit),
  margin: numOrNull(d.margin), note: d.note.trim() || null,
});

interface ProductCardData {
  product: string;
  variants: { variant: string; source: string | null; rows: Entry[] }[];
}

export default function PricingSection() {
  const { toast } = useToast();
  const [platform, setPlatform] = useState<PricingPlatform>('Amazon');
  const [account, setAccount] = useState('Both Accounts');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [costRules, setCostRules] = useState({ packingCost: 20, promoAdsCost: 20, returnLoss: 20 });
  const [platformCharges, setPlatformCharges] = useState<Record<string, any>>({});
  useEffect(() => {
    apiFetch('/api/settings').then(r => r.json()).then(j => {
      const pr = j?.profit_rules || {}; const rr = j?.return_rules || {}; setPlatformCharges(j?.platform_charges || {});
      setCostRules({
        packingCost: Number(pr.packingCost) >= 0 && pr.packingCost !== undefined ? Number(pr.packingCost) : 20,
        promoAdsCost: Number(pr.promoAdsCost) >= 0 && pr.promoAdsCost !== undefined ? Number(pr.promoAdsCost) : 20,
        returnLoss: Number(rr.restockableFixedLoss) >= 0 && rr.restockableFixedLoss !== undefined ? Number(rr.restockableFixedLoss) : 20,
      });
    }).catch(() => {});
  }, []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [variantSel, setVariantSel] = useState<Record<string, string>>({});
  const [packSel, setPackSel] = useState<Record<string, number>>({});
  const [imgError, setImgError] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [addingKey, setAddingKey] = useState<string | null>(null);
  const [addDraft, setAddDraft] = useState<Draft>(emptyDraft);
  const [deleteArmedId, setDeleteArmedId] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [details, setDetails] = useState<{ entry: Entry; variant: string; source: string | null } | null>(null);

  const loadSeqRef = useRef(0);
  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current;
    try {
      const res = await apiFetch('/api/products/pricing');
      const json = await res.json();
      if (seq !== loadSeqRef.current) return;
      if (!res.ok || !json.success) throw new Error(json.message || 'Could not load pricing');
      setEntries(json.entries);
      setLoadError(null);
    } catch (e: any) {
      if (seq === loadSeqRef.current) setLoadError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const cards = useMemo<ProductCardData[]>(() => {
    const byProduct = new Map<string, Map<string, { variant: string; source: string | null; rows: Entry[] }>>();
    for (const e of entries || []) {
      if (e.platform !== platform) continue;
      if (account !== 'Both Accounts' && e.account !== account && e.account !== 'Both Accounts') continue;
      if (!byProduct.has(e.product)) byProduct.set(e.product, new Map());
      const vm = byProduct.get(e.product)!;
      if (!vm.has(e.variant)) vm.set(e.variant, { variant: e.variant, source: e.source, rows: [] });
      vm.get(e.variant)!.rows.push(e);
    }
    return [...byProduct.entries()].map(([product, vm]) => ({ product, variants: [...vm.values()] }));
  }, [entries, platform, account]);

  const saveEdit = async (entry: Entry) => {
    if (!draft.pack.trim()) { toast({ title: 'Pack is required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const res = await apiFetch('/api/products/pricing', {
        method: 'PUT', body: JSON.stringify({ id: entry.id, ...draftBody(draft) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Could not save');
      setEntries((prev) => (prev || []).map((e) => (e.id === entry.id ? json.data : e)));
      setEditingId(null);
      toast({ title: 'Pricing saved' });
    } catch (e: any) {
      toast({ title: 'Could not save', description: e.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const addRow = async (product: string, variant: string) => {
    if (!addDraft.pack.trim()) { toast({ title: 'Pack is required', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const res = await apiFetch('/api/products/pricing', {
        method: 'POST',
        body: JSON.stringify({ account, platform, product, variant, ...draftBody(addDraft) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Could not add pack');
      setEntries((prev) => [...(prev || []), json.data]);
      setPackSel((p) => ({ ...p, [`${product}|${variant}`]: json.data.id }));
      setAddingKey(null);
      setAddDraft(emptyDraft);
      toast({ title: 'New pack added' });
    } catch (e: any) {
      toast({ title: 'Could not add pack', description: e.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const deleteRow = async (entry: Entry) => {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/products/pricing?id=${entry.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Could not delete');
      setEntries((prev) => (prev || []).filter((e) => e.id !== entry.id));
      setDeleteArmedId(null);
      toast({ title: 'Pack deleted' });
    } catch (e: any) {
      toast({ title: 'Could not delete', description: e.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const draftForm = (d: Draft, set: (d: Draft) => void) => (
    <div className="grid grid-cols-2 gap-2">
      {([
        ['pack', 'Pack (e.g. 250g / Pack of 2)'], ['price', 'Listing Price ₹'],
        ['mrp', 'MRP ₹'], ['bank', 'Bank Settlement ₹'],
        ['cost', 'Cost ₹'], ['profit', 'Profit / Order ₹'],
        ['margin', 'Margin on cost %'], ['note', 'Note'],
      ] as [keyof Draft, string][]).map(([f, label]) => (
        <label key={f} className={cn('block', (f === 'pack' || f === 'note') && 'col-span-2')}>
          <span className="mb-1 block text-[11px] font-bold text-foreground/70">{label}</span>
          <Input
            type={f === 'pack' || f === 'note' ? 'text' : 'number'}
            inputMode={f === 'pack' || f === 'note' ? undefined : 'decimal'}
            value={d[f]}
            onChange={(e) => set({ ...d, [f]: e.target.value })}
            className="h-10 rounded-2xl"
          />
        </label>
      ))}
    </div>
  );

  return (
    <div className="space-y-4">
      {/* Platform selector */}
      <div className="flex flex-wrap items-center gap-2">
        <FilterSelect label="Platform" value={platform} className="sm:max-w-xs"
          options={PLATFORMS.map(p => ({value:p,label:p}))}
          onChange={p => { setPlatform(p); setEditingId(null); setAddingKey(null); setDeleteArmedId(null); }} />
        <FilterSelect label="Account" value={account} className="sm:max-w-xs"
          options={['Both Accounts', 'Rehanza Shop', 'Rehanza Lifestyle'].map(a => ({value:a,label:a}))}
          onChange={a => { setAccount(a); setEditingId(null); setAddingKey(null); setDeleteArmedId(null); }} />
        <span className="ml-auto text-xs font-semibold text-foreground/70">
          Seed data {PRICING_UPDATED} · Latest edit (all platforms) {entries?.reduce<string | null>((latest, e) => e.updatedAt && (!latest || e.updatedAt > latest) ? e.updatedAt : latest, null) ? new Date(entries.reduce<string | null>((latest, e) => e.updatedAt && (!latest || e.updatedAt > latest) ? e.updatedAt : latest, null) as string).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'} · Saved approved values, shown as saved (not recalculated) · Margin is on total cost
        </span>
      </div>

      <p className="rounded-2xl bg-[#087346]/10 px-4 py-3 text-sm font-semibold text-foreground">
        ✏️ To edit, select a pack on the card and tap <b>Edit</b>, change the values and tap <b>Save</b> — it saves instantly.
        To add a new pack, tap <b>+ Add Pack</b>.
      </p>

      {entries === null && !loadError && (
        <p className="py-8 text-center text-sm font-semibold text-foreground/70">Loading pricing…</p>
      )}
      {loadError && (
        <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          Could not load pricing: {loadError}{' '}
          <button onClick={load} className="font-black underline">Try again</button>
        </div>
      )}
      {entries !== null && cards.length === 0 && (
        <p className="py-8 text-center text-sm font-semibold text-foreground/70">
          No pricing yet for {platform}.
        </p>
      )}

      {/* Product cards — mobile 1 column (product page jaisa), desktop 2-3 */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const variant = card.variants.find((v) => v.variant === variantSel[card.product]) || card.variants[0];
          const selKey = `${card.product}|${variant.variant}`;
          const selected = variant.rows.find((r) => r.id === packSel[selKey]) || variant.rows[0];
          const img = productImage(card.product, variant.variant);
          const imgSrc = imgError[card.product] ? FALLBACK_IMAGE : img;
          const discount = selected?.mrp && selected?.price && selected.mrp > selected.price
            ? Math.round((1 - selected.price / selected.mrp) * 100) : null;
          const margin = selected?.margin
            ?? (selected?.profit !== null && selected?.profit !== undefined && selected?.bank
              ? Math.round((selected.profit / Math.max(1, selected.bank - selected.profit)) * 100) : null);

          return (
            <div key={card.product} className="overflow-hidden rounded-[2rem] bg-card shadow-sm ring-1 ring-border/60">
              {/* Upar product image */}
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={imgSrc} alt={card.product}
                  className="h-full w-full object-cover"
                  onError={() => { if (!imgError[card.product]) setImgError((p) => ({ ...p, [card.product]: true })); }}
                />
                <span className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow">
                  <Heart className="h-4.5 w-4.5 text-[#111111]" />
                </span>
                <span className="absolute left-4 top-4 rounded-full bg-[#111111] px-3 py-1 text-[11px] font-bold text-white">
                  {platform}
                </span>
              </div>

              <div className="space-y-4 p-5">
                {/* Naam + variant toggle */}
                <div>
                  <h3 className="text-lg font-black leading-tight text-foreground">{card.product}</h3>
                  {card.variants.length > 1 ? (
                    <FilterSelect label="Variant" className="mt-2" value={variant.variant}
                      options={card.variants.map(v => ({value:v.variant,label:en(v.variant)}))}
                      onChange={v => { setVariantSel(p => ({...p,[card.product]:v})); setEditingId(null); setAddingKey(null); }} />
                  ) : (
                    <span className="mt-2 inline-block rounded-full bg-[#087346]/10 px-3 py-1 text-xs font-bold text-[#147b4f]">
                      {en(variant.variant)}
                    </span>
                  )}
                </div>

                <FilterSelect label="Choose pack" value={selected?.id ?? -1}
                  options={variant.rows.map(r => ({value:r.id,label:r.pack}))}
                  onChange={id => { setPackSel(p => ({...p,[selKey]:id})); setEditingId(null); setDeleteArmedId(null); }} />

                {selected && editingId === selected.id ? (
                  /* Inline edit form card ke andar */
                  <div className="space-y-3 rounded-3xl bg-[#087346]/5 p-4 ring-1 ring-[#087346]/20">
                    {draftForm(draft, setDraft)}
                    <div className="flex gap-2">
                      <Button disabled={saving} onClick={() => saveEdit(selected)} className="flex-1 rounded-full bg-[#087346] font-bold text-white hover:bg-[#087346]/90">
                        <Check className="mr-1 h-4 w-4" /> Save
                      </Button>
                      <Button variant="outline" disabled={saving} onClick={() => setEditingId(null)} className="rounded-full font-bold">
                        <X className="mr-1 h-4 w-4" /> Cancel
                      </Button>
                    </div>
                  </div>
                ) : selected ? (
                  <>
                    {/* Listing price + MRP */}
                    <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                      <span className="text-3xl font-black leading-none text-foreground">
                        {selected.price !== null ? formatINR(selected.price) : '—'}
                      </span>
                      {selected.mrp !== null && selected.mrp > (selected.price ?? 0) && (
                        <>
                          <span className="text-base font-semibold leading-none text-foreground/60 line-through">
                            {formatINR(selected.mrp)}
                          </span>
                          {discount !== null && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-black text-emerald-800">
                              {discount}% OFF
                            </span>
                          )}
                        </>
                      )}
                      <span className="w-full text-xs font-semibold text-foreground/70">
                        Listing Price · {selected.pack}
                        {selected.mrp !== null && selected.price ? ` · MRP is ${(selected.mrp / selected.price).toFixed(2)}x the listing price` : ''}
                      </span>
                    </div>

                    {/* Chhoti details */}
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      {([
                        ['Bank Settlement', selected.bank !== null ? formatINR(selected.bank) : '—'],
                        ['Profit / Order', selected.profit !== null ? formatINR(selected.profit) : '—'],
                        ['Margin on cost', margin !== null ? `${margin}%` : '—'],
                        ['Cost', selected.cost !== null ? formatINR(selected.cost) : '—'],
                      ] as [string, string][]).map(([label, value]) => (
                        <div key={label} className="rounded-2xl bg-muted/50 px-3.5 py-2.5">
                          <p className="text-[11px] font-bold text-foreground/70">{label}</p>
                          <p className={cn('font-black', label === 'Profit / Order' ? 'text-emerald-700' : 'text-foreground')}>{value}</p>
                        </div>
                      ))}
                    </div>
                    {selected.note && (
                      <p className="text-xs font-semibold text-foreground/80">{en(selected.note)}</p>
                    )}

                    {/* Edit / Delete */}
                    {deleteArmedId === selected.id ? (
                      <div className="flex gap-2">
                        <Button variant="destructive" disabled={saving} onClick={() => deleteRow(selected)} className="flex-1 rounded-full font-bold">
                          Delete this pack?
                        </Button>
                        <Button variant="outline" disabled={saving} onClick={() => setDeleteArmedId(null)} className="rounded-full font-bold">
                          No
                        </Button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          onClick={() => { setEditingId(selected.id); setDraft(toDraft(selected)); setAddingKey(null); }}
                          className="flex-1 rounded-full bg-[#111111] py-5 font-bold text-white hover:bg-[#111111]/90"
                        >
                          <Pencil className="mr-1.5 h-4 w-4" /> Edit
                        </Button>
                        <Button
                          variant="outline" onClick={() => setDeleteArmedId(selected.id)}
                          className="rounded-full px-4 text-red-700" aria-label="Delete pack"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </>
                ) : null}

                {/* Naya pack add */}
                {addingKey === selKey ? (
                  <div className="space-y-3 rounded-3xl bg-emerald-50/70 p-4 ring-1 ring-emerald-200">
                    {draftForm(addDraft, setAddDraft)}
                    <div className="flex gap-2">
                      <Button disabled={saving} onClick={() => addRow(card.product, variant.variant)} className="flex-1 rounded-full bg-[#111111] font-bold text-white hover:bg-[#111111]/90">
                        <Check className="mr-1 h-4 w-4" /> Add Pack
                      </Button>
                      <Button variant="outline" disabled={saving} onClick={() => { setAddingKey(null); setAddDraft(emptyDraft); }} className="rounded-full font-bold">
                        <X className="mr-1 h-4 w-4" /> Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    variant="outline"
                    onClick={() => { setAddingKey(selKey); setAddDraft(emptyDraft); setEditingId(null); }}
                    className="w-full rounded-full font-bold"
                  >
                    <Plus className="mr-1 h-4 w-4" /> Add Pack
                  </Button>
                )}

                <div className="flex items-end justify-between gap-2">
                  <p className="text-[11px] font-semibold text-foreground/70">
                    {variant.source ? `Source: ${en(variant.source)}` : ''}
                    {selected?.updatedAt ? `${variant.source ? ' · ' : ''}Saved ${new Date(selected.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}
                  </p>
                  {selected && (
                    <button
                      onClick={() => setDetails({ entry: selected, variant: variant.variant, source: variant.source })}
                      className="shrink-0 rounded-full bg-muted/60 px-3.5 py-1.5 text-xs font-black text-foreground transition-all hover:bg-muted"
                    >
                      View Details
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>


      {/* Pricing breakdown modal */}
      {details && (() => {
        const e = details.entry;
        const withAds = /with ads/i.test(details.variant);
        const packaging = costRules.packingCost, ads = withAds ? costRules.promoAdsCost : 0, returns = costRules.returnLoss;
        const promo = withAds && e.price ? Math.round(e.price * 0.05) : 0;
        const charge = platformCharges[String(e.platform || '').toLowerCase()] || {};
        // QA-18: blank/null charges = not configured, not a ₹0 estimate.
        const chargesConfigured = ['commission', 'collectionFee', 'fixedFee', 'shippingFee']
          .some((k) => charge[k] !== null && charge[k] !== undefined && charge[k] !== '');
        const estimatedFees = e.price !== null && chargesConfigured
          ? Math.round(e.price * ((Number(charge.commission) || 0) + (Number(charge.collectionFee) || 0)) / 100 + (Number(charge.fixedFee) || 0) + (Number(charge.shippingFee) || 0)) : null;
        const feesShipping = e.price !== null && e.bank !== null
          ? Math.max(e.price - e.bank - promo, 0) : estimatedFees;
        const breakEven = e.cost !== null ? e.cost + packaging + ads + returns : null;
        const rows: [string, string][] = [
          ['Listing Price', e.price !== null ? formatINR(e.price) : '—'],
          [e.mrp !== null && e.price ? `MRP (${(e.mrp / e.price).toFixed(2)}x listing price)` : 'MRP', e.mrp !== null ? formatINR(e.mrp) : '—'],
          ['Product Cost', e.cost !== null ? formatINR(e.cost) : '—'],
          ['Packaging', formatINR(packaging)],
          ['Ads', ads ? formatINR(ads) : '—'],
          ['Returns', formatINR(returns)],
          ['Promo (5%)', promo ? formatINR(promo) : '—'],
          ['Platform Fees & Shipping (Settings estimate)', feesShipping !== null ? formatINR(feesShipping) : 'Not configured in Settings'],
          ['Break-even Price (bank needed)', breakEven !== null ? formatINR(breakEven) : '—'],
          ['Settlement Price (Bank)', e.bank !== null ? formatINR(e.bank) : '—'],
          ['Margin on cost', e.margin !== null ? `${e.margin}%` : '—'],
          ['Profit / Order', e.profit !== null ? formatINR(e.profit) : '—'],
          ['Source', details.source ? en(details.source) : '—'],
          ['Last saved', e.updatedAt ? new Date(e.updatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—'],
        ];
        return (
          <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-3 sm:items-center" onClick={() => setDetails(null)}>
            <div className="max-h-[88vh] w-full max-w-md overflow-y-auto rounded-[2rem] bg-card p-5 shadow-xl" onClick={(ev) => ev.stopPropagation()}>
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-lg font-black text-foreground">{e.product}</h3>
                  <p className="text-xs font-semibold text-foreground/70">{platform} · {en(details.variant)} · {e.pack}</p>
                </div>
                <button onClick={() => setDetails(null)} aria-label="Close details" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted/60 font-black text-foreground">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="mt-4 divide-y divide-border/60">
                {rows.map(([label, value]) => (
                  <div key={label} className="flex items-center justify-between py-2.5 text-sm">
                    <span className="font-semibold text-foreground/70">{label}</span>
                    <span className="font-black text-foreground">{value}</span>
                  </div>
                ))}
              </div>
              <p className="mt-3 text-[11px] font-semibold text-foreground/70">
                Packaging, ads and return costs come from Settings (Finance Rules). Platform Fees &amp; Shipping = Listing Price − Settlement − Promo.
                {details.source ? ` Source: ${en(details.source)}.` : ''}
              </p>
            </div>
          </div>
        );
      })()}

      <p className="text-xs font-medium text-foreground/80">
        On Meesho, shipping is added separately in the panel. On Myntra, the delivery charge is added separately to the customer price.
        On Flipkart, set the Bank Settlement — the panel builds the Listing Price itself.
      </p>
    </div>
  );
}
