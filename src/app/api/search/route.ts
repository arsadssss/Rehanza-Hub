import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ensureMarketplaceOrdersTable } from '@/lib/marketplace/orders-service';
import { ensureProductListingColumns } from '@/lib/products/listings-service';
import { searchStoreOrders } from '@/lib/rehanza/client';

export const revalidate = 0;

/**
 * GET /api/search?q= — global header search.
 * Searches marketplace orders, product listings and website (store)
 * orders in parallel; each group links to its page pre-filtered by the
 * result. A failing source returns an empty group, not an error page.
 */

export interface SearchResultItem {
  id: string;
  title: string;
  subtitle: string;
  href: string;
}
export interface SearchResultGroup {
  type: 'marketplace-orders' | 'listings' | 'website-orders';
  label: string;
  items: SearchResultItem[];
}

const LIMIT = 6;
const inr = (n: number) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

async function searchMarketplaceOrders(q: string): Promise<SearchResultItem[]> {
  await ensureMarketplaceOrdersTable();
  const like = `%${q}%`;
  const rows = await sql`
    SELECT id, platform, account, order_id, product, amount, status, order_date::text AS order_date
    FROM marketplace_orders
    WHERE order_id ILIKE ${like} OR product ILIKE ${like}
       OR platform ILIKE ${like} OR account ILIKE ${like} OR status ILIKE ${like}
    ORDER BY order_date DESC, id DESC
    LIMIT ${LIMIT}
  `;
  return rows.map((r: any) => ({
    id: `marketplace-${r.id}`,
    title: `${r.order_id} · ${r.product || '—'}`,
    subtitle: `${r.platform} · ${r.account} · ${r.status} · ${inr(r.amount)} · ${String(r.order_date).slice(0, 10)}`,
    href: `/marketplace?tab=orders&search=${encodeURIComponent(r.order_id)}`,
  }));
}

async function searchListings(q: string): Promise<SearchResultItem[]> {
  await ensureProductListingColumns();
  const like = `%${q}%`;
  const rows = await sql`
    SELECT ps.id, ps.sku, ps.title, ps.variant, ps.platform, ps.price, a.name AS account_name
    FROM product_skus ps
    LEFT JOIN accounts a ON a.id::text = ps.account_id::text
    WHERE ps.product_type IN ('bottle', 'juicer', 'makhana')
      AND (ps.sku ILIKE ${like} OR ps.title ILIKE ${like}
           OR ps.variant ILIKE ${like} OR ps.platform ILIKE ${like})
    ORDER BY ps.platform ASC, ps.sku ASC
    LIMIT ${LIMIT}
  `;
  return rows.map((r: any) => ({
    id: `listing-${r.id}`,
    title: `${r.sku}${r.title ? ` · ${r.title}` : ''}`,
    subtitle: [r.platform, r.account_name, r.variant, r.price != null ? inr(r.price) : '']
      .filter(Boolean)
      .join(' · '),
    href: `/products?search=${encodeURIComponent(r.sku)}`,
  }));
}

async function searchWebsiteOrders(q: string): Promise<SearchResultItem[]> {
  const result = await searchStoreOrders(q, { page: 1, perPage: LIMIT });
  return (result.data || []).map((o) => ({
    id: `website-${o.id}`,
    title: `#${o.number || o.id} · ${o.items.map((i) => i.name).join(', ') || '—'}`,
    subtitle: `Rehanza Store · ${`${o.customer.first_name} ${o.customer.last_name}`.trim()} · ${o.status} · ${inr(o.total)}`,
    href: `/marketplace?tab=store&search=${encodeURIComponent(o.number || String(o.id))}`,
  }));
}

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!(session?.user as { id?: string } | undefined)?.id) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const q = (request.nextUrl.searchParams.get('q') || '').trim().slice(0, 100);
  if (q.length < 2) {
    return NextResponse.json({ success: true, query: q, groups: [] });
  }

  const settled = await Promise.allSettled([
    searchMarketplaceOrders(q),
    searchListings(q),
    searchWebsiteOrders(q),
  ]);
  const labels: SearchResultGroup[] = [
    { type: 'marketplace-orders', label: 'Marketplace Orders', items: [] },
    { type: 'listings', label: 'Products / Listings', items: [] },
    { type: 'website-orders', label: 'Website Orders', items: [] },
  ];
  settled.forEach((result, i) => {
    if (result.status === 'fulfilled') labels[i].items = result.value;
    else console.error(`Global search ${labels[i].type} failed:`, result.reason?.message || result.reason);
  });

  return NextResponse.json({
    success: true,
    query: q,
    groups: labels.filter((g) => g.items.length > 0),
  });
}
