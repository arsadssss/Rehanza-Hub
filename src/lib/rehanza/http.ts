/**
 * Shared helpers for the /api/website/* route handlers.
 * Every handler requires a signed-in CRM session (NextAuth) — the REHANZA
 * API key itself is only ever used server-side by src/lib/rehanza/client.
 */
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { RehanzaApiError, RehanzaNotConfiguredError } from './client';

export async function requireSession(): Promise<boolean> {
  try {
    const session = await getServerSession(authOptions);
    return Boolean((session?.user as { id?: string } | undefined)?.id);
  } catch {
    return false;
  }
}

export function unauthorizedResponse(): NextResponse {
  return NextResponse.json(
    { success: false, message: 'Unauthorized. Please sign in to the CRM.' },
    { status: 401 }
  );
}

export function errorResponse(error: unknown): NextResponse {
  if (error instanceof RehanzaNotConfiguredError) {
    return NextResponse.json(
      {
        success: false,
        message:
          'Website API is not configured. Add REHANZA_API_KEY to the server environment.',
      },
      { status: 503 }
    );
  }
  if (error instanceof RehanzaApiError) {
    // Upstream 4xx passes through; upstream 5xx becomes a 502 here.
    const status = error.status >= 500 ? 502 : error.status;
    return NextResponse.json(
      { success: false, message: error.message, code: error.code },
      { status }
    );
  }
  console.error('Website API route error:', (error as Error)?.message || 'unknown');
  return NextResponse.json(
    { success: false, message: 'Unable to load website data. Please try again.' },
    { status: 500 }
  );
}

export function parseListQuery(url: string): { page: number; perPage: number; status: string; search: string } {
  const searchParams = new URL(url).searchParams;
  const page = Math.max(1, Number.parseInt(searchParams.get('page') || '1', 10) || 1);
  const perPage = Math.min(
    100,
    Math.max(1, Number.parseInt(searchParams.get('per_page') || '25', 10) || 25)
  );
  return { page, perPage, status: searchParams.get('status') || '', search: (searchParams.get('search') || '').trim() };
}
