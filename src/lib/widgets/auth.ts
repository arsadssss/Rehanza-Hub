import { createHash, timingSafeEqual } from 'crypto';
import { NextResponse } from 'next/server';

/**
 * Widget API authentication (iPhone Scriptable widgets, 27 Dec 2026).
 *
 * Read-only endpoints guarded by a dedicated, revocable bearer token
 * (WIDGET_API_TOKEN, server-side env only). The token is never accepted
 * via query parameters. Revoke/rotate by changing the env value in
 * Vercel and re-entering the new token in the Scriptable app.
 */

const RATE_LIMIT = 60; // requests per minute per IP
const RATE_WINDOW_MS = 60_000;

// In-memory limiter: good enough for a single-owner widget polling every
// ~15 minutes; resets on cold start, which only makes it more lenient.
const hits = new Map<string, number[]>();

function clientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return request.headers.get('x-real-ip') || 'unknown';
}

export function checkRateLimit(request: Request): boolean {
  const now = Date.now();
  const ip = clientIp(request);
  const recent = (hits.get(ip) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  // Opportunistic cleanup so the map cannot grow unbounded.
  if (hits.size > 1000) {
    for (const [key, times] of hits) {
      if (!times.some((t) => now - t < RATE_WINDOW_MS)) hits.delete(key);
    }
  }
  return true;
}

function tokensMatch(provided: string, expected: string): boolean {
  // Hash both sides first so timingSafeEqual always compares equal-length
  // buffers and neither length nor content leaks through timing.
  const a = createHash('sha256').update(provided).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

export type WidgetAuthResult =
  | { ok: true }
  | { ok: false; response: NextResponse };

/**
 * Verify the Authorization: Bearer <token> header.
 * Returns a ready-to-send error response when access must be denied:
 * 503 when the server token is not configured, 429 when rate limited,
 * 401 for a missing or wrong token.
 */
export function authorizeWidgetRequest(request: Request): WidgetAuthResult {
  const expected = process.env.WIDGET_API_TOKEN;
  if (!expected) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Widget API is not configured' },
        { status: 503, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  if (!checkRateLimit(request)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Too many requests' },
        { status: 429, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  const header = request.headers.get('authorization') || '';
  const provided = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!provided || !tokensMatch(provided, expected)) {
    return {
      ok: false,
      response: NextResponse.json(
        { success: false, error: 'Unauthorized' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } },
      ),
    };
  }

  return { ok: true };
}
