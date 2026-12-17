import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import {
  getPricingEntries,
  createPricingEntry,
  updatePricingEntry,
  deletePricingEntry,
} from '@/lib/products/pricing-service';

export const revalidate = 0;

/**
 * Editable pricing (Products page > Pricing section).
 * GET    /api/products/pricing          — sare entries (pehli baar seed ho jata hai)
 * POST   /api/products/pricing          { platform, product, variant, pack, cost, price, bank, profit, margin, note }
 * PUT    /api/products/pricing          { id, ...fields }
 * DELETE /api/products/pricing?id=...
 */

async function unauthorized() {
  const session = await getServerSession(authOptions);
  return session
    ? null
    : NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
}

export async function GET() {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const entries = await getPricingEntries();
    return NextResponse.json({ success: true, entries });
  } catch (error: any) {
    console.error('API Pricing GET Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Could not load pricing' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const body = await request.json();
    const entry = await createPricingEntry(body);
    return NextResponse.json({ success: true, data: entry }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Could not add row' },
      { status: 400 },
    );
  }
}

export async function PUT(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ success: false, message: 'Row id is required' }, { status: 400 });
    }
    const entry = await updatePricingEntry(Number(body.id), body);
    return NextResponse.json({ success: true, data: entry });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Could not update row' },
      { status: 400 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  const denied = await unauthorized();
  if (denied) return denied;
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, message: 'Row id is required' }, { status: 400 });
    }
    await deletePricingEntry(Number(id));
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Could not delete row' },
      { status: 400 },
    );
  }
}
