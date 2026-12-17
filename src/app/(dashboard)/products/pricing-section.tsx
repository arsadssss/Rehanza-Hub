'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatINR } from '@/lib/format';
import { cn } from '@/lib/utils';
import { apiFetch } from '@/lib/apiFetch';
import { useToast } from '@/hooks/use-toast';
import { PRICING_UPDATED, type PricingPlatform } from '@/lib/pricing-data';
import { Check, Heart, Pencil, Plus, Trash2, X } from 'lucide-react';

const PLATFORMS: PricingPlatform[] = ['Amazon', 'Flipkart', 'Meesho', 'Myntra'];

// Product card image — public/images/pricing/*.webp (workspace product photos se).
// Image load fail ho to gradient placeholder dikhega, broken image kabhi nahi.
const PRODUCT_IMAGE: Record<string, string> = {
  Makhana: '/images/pricing/makhana.webp',
  'Water Steel Bottle': '/images/pricing/bottle.webp',
  'Manual Hand Juicer': '/images/pricing/juicer.webp',
};
const PRODUCT_GRADIENT: Record<string, string> = {
  Makhana: 'from-emerald-700 via-emerald-600 to-amber-500',
  'Water Steel Bottle': 'from-slate-700 via-slate-500 to-sky-400',
  'Manual Hand Juicer': 'from-orange-600 via-amber-500 to-lime-500',
};

interface Entry {
  id: number;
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
  const [entries, setEntries] = useState<Entry[] | null>(null);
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

  const load = useCallback(async () => {
    try {
      const res = await apiFetch('/api/products/pricing');
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Pricing load nahi hui');
      setEntries(json.entries);
      setLoadError(null);
    } catch (e: any) {
      setLoadError(e.message);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const cards = useMemo<ProductCardData[]>(() => {
    const byProduct = new Map<string, Map<string, { variant: string; source: string | null; rows: Entry[] }>>();
    for (const e of entries || []) {
      if (e.platform !== platform) continue;
      if (!byProduct.has(e.product)) byProduct.set(e.product, new Map());
      const vm = byProduct.get(e.product)!;
      if (!vm.has(e.variant)) vm.set(e.variant, { variant: e.variant, source: e.source, rows: [] });
      vm.get(e.variant)!.rows.push(e);
    }
    return [...byProduct.entries()].map(([product, vm]) => ({ product, variants: [...vm.values()] }));
  }, [entries, platform]);

  const saveEdit = async (entry: Entry) => {
    if (!draft.pack.trim()) { toast({ title: 'Pack zaruri hai', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const res = await apiFetch('/api/products/pricing', {
        method: 'PUT', body: JSON.stringify({ id: entry.id, ...draftBody(draft) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Save nahi hua');
      setEntries((prev) => (prev || []).map((e) => (e.id === entry.id ? json.data : e)));
      setEditingId(null);
      toast({ title: 'Pricing save ho gayi' });
    } catch (e: any) {
      toast({ title: 'Save nahi hua', description: e.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const addRow = async (product: string, variant: string) => {
    if (!addDraft.pack.trim()) { toast({ title: 'Pack zaruri hai', variant: 'destructive' }); return; }
    setSaving(true);
    try {
      const res = await apiFetch('/api/products/pricing', {
        method: 'POST',
        body: JSON.stringify({ platform, product, variant, ...draftBody(addDraft) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Row add nahi hui');
      setEntries((prev) => [...(prev || []), json.data]);
      setPackSel((p) => ({ ...p, [`${product}|${variant}`]: json.data.id }));
      setAddingKey(null);
      setAddDraft(emptyDraft);
      toast({ title: 'Naya pack add ho gaya' });
    } catch (e: any) {
      toast({ title: 'Row add nahi hui', description: e.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const deleteRow = async (entry: Entry) => {
    setSaving(true);
    try {
      const res = await apiFetch(`/api/products/pricing?id=${entry.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.message || 'Delete nahi hua');
      setEntries((prev) => (prev || []).filter((e) => e.id !== entry.id));
      setDeleteArmedId(null);
      toast({ title: 'Pack delete ho gaya' });
    } catch (e: any) {
      toast({ title: 'Delete nahi hua', description: e.message, variant: 'destructive' });
    } finally { setSaving(false); }
  };

  const draftForm = (d: Draft, set: (d: Draft) => void) => (
    <div className="grid grid-cols-2 gap-2">
      {([
        ['pack', 'Pack (jaise 250g / Pack of 2)'], ['price', 'Listing Price ₹'],
        ['mrp', 'MRP ₹'], ['bank', 'Bank Me Aayega ₹'],
        ['cost', 'Cost ₹'], ['profit', 'Profit / Order ₹'],
        ['margin', 'Margin %'], ['note', 'Note'],
      ] as [keyof Draft, string][]).map(([f, label]) => (
        <label key={f} className={cn('block', (f === 'pack' || f === 'note') && 'col-span-2')}>
          <span className="mb-1 block text-[11px] font-bold text-muted-foreground">{label}</span>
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
      {/* Platform tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {PLATFORMS.map((p) => (
          <button
            key={p}
            onClick={() => { setPlatform(p); setEditingId(null); setAddingKey(null); setDeleteArmedId(null); }}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-bold transition-all',
              platform === p ? 'bg-[#111111] text-white' : 'bg-muted/60 text-foreground hover:bg-muted'
            )}
          >
            {p}
          </button>
        ))}
        <span className="ml-auto text-xs font-semibold text-muted-foreground">
          Updated {PRICING_UPDATED} · Makhana cost ₹600/kg, margin 10%
        </span>
      </div>

      <p className="rounded-2xl bg-[#ff5a1f]/10 px-4 py-3 text-sm font-semibold text-foreground">
        ✏️ Edit karne ke liye card par pack select karke <b>Edit</b> dabao, badal kar <b>Save</b> karo — turant save ho jayega.
        Naya pack jodne ke liye <b>+ Pack Add Karo</b> dabao.
      </p>

      {entries === null && !loadError && (
        <p className="py-8 text-center text-sm font-semibold text-muted-foreground">Pricing load ho rahi hai…</p>
      )}
      {loadError && (
        <div className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-semibold text-red-700">
          Pricing load nahi hui: {loadError}{' '}
          <button onClick={load} className="font-black underline">Dobara try karo</button>
        </div>
      )}
      {entries !== null && cards.length === 0 && (
        <p className="py-8 text-center text-sm font-semibold text-muted-foreground">
          {platform} par abhi koi pricing nahi hai.
        </p>
      )}

      {/* Product cards — mobile 1 column (product page jaisa), desktop 2-3 */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        {cards.map((card) => {
          const variant = card.variants.find((v) => v.variant === variantSel[card.product]) || card.variants[0];
          const selKey = `${card.product}|${variant.variant}`;
          const selected = variant.rows.find((r) => r.id === packSel[selKey]) || variant.rows[0];
          const img = PRODUCT_IMAGE[card.product] || (/makhana|dry fruit/i.test(card.product) ? '/images/pricing/makhana.webp' : /bottle/i.test(card.product) ? '/images/pricing/bottle.webp' : /juicer/i.test(card.product) ? '/images/pricing/juicer.webp' : undefined);
          const showImg = img && !imgError[card.product];
          const discount = selected?.mrp && selected?.price && selected.mrp > selected.price
            ? Math.round((1 - selected.price / selected.mrp) * 100) : null;
          const margin = selected?.margin
            ?? (selected?.profit !== null && selected?.profit !== undefined && selected?.bank
              ? Math.round((selected.profit / selected.bank) * 100) : null);

          return (
            <div key={card.product} className="overflow-hidden rounded-[2rem] bg-card shadow-sm ring-1 ring-border/60">
              {/* Upar product image */}
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-muted/40">
                {showImg ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={img} alt={card.product}
                    className="h-full w-full object-cover"
                    onError={() => setImgError((p) => ({ ...p, [card.product]: true }))}
                  />
                ) : (
                  <div className={cn('flex h-full w-full items-center justify-center bg-gradient-to-br px-6 text-center', PRODUCT_GRADIENT[card.product] || 'from-slate-600 to-slate-400')}>
                    <span className="text-2xl font-black text-white drop-shadow">{card.product}</span>
                  </div>
                )}
                <span className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/90 shadow">
                  <Heart className="h-4.5 w-4.5 text-[#111111]" />
                </span>
                <span className="absolute left-4 top-4 rounded-full bg-[#111111]/85 px-3 py-1 text-[11px] font-bold text-white">
                  {platform}
                </span>
              </div>

              <div className="space-y-4 p-5">
                {/* Naam + variant toggle */}
                <div>
                  <h3 className="text-lg font-black leading-tight text-foreground">{card.product}</h3>
                  {card.variants.length > 1 ? (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {card.variants.map((v) => (
                        <button
                          key={v.variant}
                          onClick={() => { setVariantSel((p) => ({ ...p, [card.product]: v.variant })); setEditingId(null); setAddingKey(null); }}
                          className={cn(
                            'rounded-full px-3 py-1.5 text-xs font-bold transition-all',
                            v.variant === variant.variant
                              ? 'bg-[#ff5a1f] text-white'
                              : 'bg-muted/60 text-foreground hover:bg-muted'
                          )}
                        >
                          {v.variant}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <span className="mt-2 inline-block rounded-full bg-[#ff5a1f]/10 px-3 py-1 text-xs font-bold text-[#ff5a1f]">
                      {variant.variant}
                    </span>
                  )}
                </div>

                {/* Pack pills */}
                <div>
                  <p className="mb-2 text-xs font-bold text-muted-foreground">Pack Chuno</p>
                  <div className="flex flex-wrap gap-2">
                    {variant.rows.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => { setPackSel((p) => ({ ...p, [selKey]: r.id })); setEditingId(null); setDeleteArmedId(null); }}
                        className={cn(
                          'rounded-full px-4 py-2 text-sm font-bold transition-all',
                          selected?.id === r.id
                            ? 'bg-[#111111] text-white'
                            : 'bg-muted/60 text-foreground hover:bg-muted'
                        )}
                      >
                        {r.pack}
                      </button>
                    ))}
                  </div>
                </div>

                {selected && editingId === selected.id ? (
                  /* Inline edit form card ke andar */
                  <div className="space-y-3 rounded-3xl bg-[#ff5a1f]/5 p-4 ring-1 ring-[#ff5a1f]/20">
                    {draftForm(draft, setDraft)}
                    <div className="flex gap-2">
                      <Button disabled={saving} onClick={() => saveEdit(selected)} className="flex-1 rounded-full bg-[#ff5a1f] font-bold text-white hover:bg-[#ff5a1f]/90">
                        <Check className="mr-1 h-4 w-4" /> Save Karo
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
                          <span className="text-base font-semibold leading-none text-muted-foreground line-through">
                            {formatINR(selected.mrp)}
                          </span>
                          {discount !== null && (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-black text-emerald-700">
                              {discount}% OFF
                            </span>
                          )}
                        </>
                      )}
                      <span className="w-full text-xs font-semibold text-muted-foreground">
                        Listing Price · {selected.pack}
                      </span>
                    </div>

                    {/* Chhoti details */}
                    <div className="grid grid-cols-2 gap-2 text-sm">
                      {([
                        ['Bank Me Aayega', selected.bank !== null ? formatINR(selected.bank) : '—'],
                        ['Profit / Order', selected.profit !== null ? formatINR(selected.profit) : '—'],
                        ['Margin', margin !== null ? `${margin}%` : '—'],
                        ['Cost', selected.cost !== null ? formatINR(selected.cost) : '—'],
                      ] as [string, string][]).map(([label, value]) => (
                        <div key={label} className="rounded-2xl bg-muted/50 px-3.5 py-2.5">
                          <p className="text-[11px] font-bold text-muted-foreground">{label}</p>
                          <p className={cn('font-black', label === 'Profit / Order' ? 'text-emerald-600' : 'text-foreground')}>{value}</p>
                        </div>
                      ))}
                    </div>
                    {selected.note && (
                      <p className="text-xs font-medium text-muted-foreground">{selected.note}</p>
                    )}

                    {/* Edit / Delete */}
                    {deleteArmedId === selected.id ? (
                      <div className="flex gap-2">
                        <Button variant="destructive" disabled={saving} onClick={() => deleteRow(selected)} className="flex-1 rounded-full font-bold">
                          Pakka Delete Karo?
                        </Button>
                        <Button variant="outline" disabled={saving} onClick={() => setDeleteArmedId(null)} className="rounded-full font-bold">
                          Nahi
                        </Button>
                      </div>
                    ) : (
                      <div className="flex gap-2">
                        <Button
                          onClick={() => { setEditingId(selected.id); setDraft(toDraft(selected)); setAddingKey(null); }}
                          className="flex-1 rounded-full bg-[#111111] py-5 font-bold text-white hover:bg-[#111111]/90"
                        >
                          <Pencil className="mr-1.5 h-4 w-4" /> Edit Karo
                        </Button>
                        <Button
                          variant="outline" onClick={() => setDeleteArmedId(selected.id)}
                          className="rounded-full px-4 text-red-600" aria-label="Pack delete karo"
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
                        <Check className="mr-1 h-4 w-4" /> Pack Add Karo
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
                    <Plus className="mr-1 h-4 w-4" /> Pack Add Karo
                  </Button>
                )}

                {variant.source && (
                  <p className="text-[11px] font-medium text-muted-foreground/80">Source: {variant.source}</p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">
        Meesho par shipping panel me alag add hota hai. Myntra delivery charge customer price me alag add karega.
        Flipkart par Bank Settlement set karna hai, Listing Price panel khud banata hai.
      </p>
    </div>
  );
}
