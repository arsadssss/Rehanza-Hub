/**
 * Server-only typed client for the REHANZA Commerce API.
 *
 * SECURITY: the API key lives in the server-side environment variable
 * REHANZA_API_KEY. It is never exposed to the browser — this module is only
 * imported by Next.js API route handlers (src/app/api/website/*). Never
 * import it from a client component, never prefix the variable with
 * NEXT_PUBLIC_*, and never log the key or full API responses.
 *
 * Request flow: CRM browser -> Next.js /api/website/* route -> this client
 * -> https://rehanza.in/wp-json/rehanza/v1 (Bearer auth, server-side only).
 */
import type {
  RehanzaCustomer,
  RehanzaItemResponse,
  RehanzaListResponse,
  RehanzaOrder,
  RehanzaProduct,
  RehanzaSummary,
} from './types';

export class RehanzaApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class RehanzaNotConfiguredError extends Error {
  constructor() {
    super('REHANZA_API_KEY is not configured on the server.');
  }
}

const DEFAULT_BASE_URL = 'https://rehanza.in/wp-json/rehanza/v1';

function getConfig(): { baseUrl: string; apiKey: string } {
  const baseUrl =
    process.env.REHANZA_API_BASE_URL?.replace(/\/$/, '') || DEFAULT_BASE_URL;
  const apiKey = process.env.REHANZA_API_KEY || '';
  if (!apiKey) {
    throw new RehanzaNotConfiguredError();
  }
  return { baseUrl, apiKey };
}

function normaliseSummary(data: unknown): RehanzaSummary {
  const raw = data as RehanzaSummary;
  // The API serialises an empty status_counts object as [] (PHP behaviour).
  const statusCounts = Array.isArray(raw.status_counts)
    ? {}
    : raw.status_counts || {};
  return {
    date: raw.date,
    orders_today: raw.orders_today ?? 0,
    sales_today: raw.sales_today ?? 0,
    currency: raw.currency || 'INR',
    status_counts: statusCounts,
  };
}

async function request<T>(path: string, params?: Record<string, string>): Promise<T> {
  const { baseUrl, apiKey } = getConfig();
  const url = new URL(`${baseUrl}${path}`);
  if (params) {
    for (const [key, value] of Object.entries(params)) {
      if (value !== '') url.searchParams.set(key, value);
    }
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);

  let response: Response;
  try {
    response = await fetch(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      cache: 'no-store',
      signal: controller.signal,
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') {
      throw new RehanzaApiError(504, 'rehanza_api_timeout', 'REHANZA API request timed out.');
    }
    throw new RehanzaApiError(502, 'rehanza_api_unreachable', 'Could not reach the REHANZA API.');
  } finally {
    clearTimeout(timeout);
  }

  const text = await response.text();
  let body: { success?: boolean; message?: string; code?: string; data?: unknown } = {};
  try {
    body = text ? (JSON.parse(text) as typeof body) : {};
  } catch {
    body = {};
  }

  if (!response.ok) {
    // Log status only — never log the key, the URL query, or response bodies.
    console.error('REHANZA API request failed:', response.status, path);
    throw new RehanzaApiError(
      response.status,
      body.code || 'rehanza_api_error',
      body.message || `REHANZA API returned HTTP ${response.status}.`
    );
  }

  return body as T;
}

export interface RehanzaListParams {
  page?: number;
  perPage?: number;
}

function listParams(params?: RehanzaListParams & { status?: string }): Record<string, string> {
  const page = Math.max(1, params?.page ?? 1);
  const perPage = Math.min(100, Math.max(1, params?.perPage ?? 25));
  const out: Record<string, string> = {
    page: String(page),
    per_page: String(perPage),
  };
  if (params?.status) out.status = params.status;
  return out;
}

export async function getDashboardSummary(): Promise<RehanzaSummary> {
  const body = await request<RehanzaItemResponse<unknown>>('/dashboard/summary');
  return normaliseSummary(body.data);
}

/**
 * The REHANZA API serialises order dates with WC_DateTime->date('c'), which
 * yields the site-timezone (Asia/Kolkata) wall time but labels it +00:00.
 * Verified 17 Dec 2026: order #1151 date_created "2026-12-17T09:58:24+00:00"
 * while the new-order email arrived 04:28 UTC (= 09:58 IST). Parsing the
 * label literally shifts every order +5:30 into the future, so re-label
 * order timestamps as +05:30 before any display formatting.
 */
function normaliseOrderDates(order: RehanzaOrder): RehanzaOrder {
  const fix = (value: string | null | undefined) =>
    typeof value === 'string' ? value.replace(/\+00:00$/, '+05:30') : value;
  return {
    ...order,
    date_created: fix(order.date_created) as string,
    date_modified: fix(order.date_modified) as string,
  };
}

export async function getOrders(
  params?: RehanzaListParams & { status?: string }
): Promise<RehanzaListResponse<RehanzaOrder>> {
  const body = await request<RehanzaListResponse<RehanzaOrder>>(
    '/orders',
    listParams(params)
  );
  return { ...body, data: (body.data || []).map(normaliseOrderDates) };
}

export async function getOrder(id: number): Promise<RehanzaOrder> {
  const body = await request<RehanzaItemResponse<RehanzaOrder>>(`/orders/${id}`);
  return normaliseOrderDates(body.data);
}

export async function getProducts(
  params?: RehanzaListParams
): Promise<RehanzaListResponse<RehanzaProduct>> {
  return request<RehanzaListResponse<RehanzaProduct>>(
    '/products',
    listParams(params)
  );
}

export async function getCustomers(
  params?: RehanzaListParams
): Promise<RehanzaListResponse<RehanzaCustomer>> {
  return request<RehanzaListResponse<RehanzaCustomer>>(
    '/customers',
    listParams(params)
  );
}

/** IST calendar date (yyyy-mm-dd) of a store order. */
export function storeOrderIstDate(order: RehanzaOrder): string {
  const d = new Date(order.date_created);
  if (Number.isNaN(d.getTime())) return String(order.date_created).slice(0, 10);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

/** TEST orders are hidden everywhere in the CRM (existing store-tab rule). */
export function isTestStoreOrder(order: RehanzaOrder): boolean {
  const name = `${order.customer.first_name} ${order.customer.last_name}`.toLowerCase();
  return name.includes('test') || order.items.some((i) => i.name.toLowerCase().includes('test order'));
}

export function storeOrderMatchesSearch(order: RehanzaOrder, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/^#/, '');
  if (!q) return true;
  const haystack = [
    String(order.id),
    order.number,
    order.customer.first_name,
    order.customer.last_name,
    order.customer.email,
    order.customer.phone,
    order.status,
    ...order.items.flatMap((item) => [item.name, item.sku]),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

/**
 * Fetch store orders across ALL upstream pages (100/page) — no fixed
 * order cap. The bridge API only supports page/per_page/status, so
 * search and date-range filtering happen here on the server.
 * With `from` set, pages are read newest-first and reading stops once
 * a whole page is older than `from`; without it, remaining pages are
 * fetched in parallel chunks.
 */
export async function getStoreOrdersAcrossPages(options?: {
  status?: string;
  from?: string;
  to?: string;
}): Promise<RehanzaOrder[]> {
  const first = await getOrders({ page: 1, perPage: 100, status: options?.status });
  const totalPages = Math.max(1, first.pagination?.total_pages || 1);
  const all: RehanzaOrder[] = [...(first.data || [])];

  const pageIsOlderThanFrom = (rows: RehanzaOrder[]) =>
    Boolean(options?.from) &&
    rows.length > 0 &&
    rows.every((o) => storeOrderIstDate(o) < (options?.from as string));

  if (totalPages > 1 && !pageIsOlderThanFrom(first.data || [])) {
    if (options?.from) {
      for (let page = 2; page <= totalPages; page++) {
        const res = await getOrders({ page, perPage: 100, status: options?.status });
        all.push(...(res.data || []));
        if (pageIsOlderThanFrom(res.data || [])) break;
      }
    } else {
      const CHUNK = 5;
      for (let start = 2; start <= totalPages; start += CHUNK) {
        const pages = Array.from(
          { length: Math.min(CHUNK, totalPages - start + 1) },
          (_, i) => start + i,
        );
        const results = await Promise.all(
          pages.map((page) => getOrders({ page, perPage: 100, status: options?.status })),
        );
        for (const res of results) all.push(...(res.data || []));
      }
    }
  }

  return all.filter((order) => {
    if (isTestStoreOrder(order)) return false;
    const date = storeOrderIstDate(order);
    if (options?.from && date < options.from) return false;
    if (options?.to && date > options.to) return false;
    return true;
  });
}

/**
 * Server-side search across every store order (not just the visible
 * page), returned with real pagination over the matches.
 */
export async function searchStoreOrders(
  query: string,
  params?: RehanzaListParams & { status?: string },
): Promise<RehanzaListResponse<RehanzaOrder>> {
  const page = Math.max(1, params?.page ?? 1);
  const perPage = Math.min(100, Math.max(1, params?.perPage ?? 25));
  const matches = (await getStoreOrdersAcrossPages({ status: params?.status })).filter(
    (order) => storeOrderMatchesSearch(order, query),
  );
  const total = matches.length;
  return {
    success: true,
    data: matches.slice((page - 1) * perPage, page * perPage),
    pagination: {
      page,
      per_page: perPage,
      total,
      total_pages: Math.max(1, Math.ceil(total / perPage)),
    },
  };
}
