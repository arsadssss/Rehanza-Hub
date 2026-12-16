import { NextRequest, NextResponse } from 'next/server';
import {
  getListings,
  upsertListing,
  updateListing,
  deleteListing,
} from '@/lib/products/listings-service';

export const revalidate = 0;

/**
 * Platform listings (redesigned Products page).
 * GET    /api/products/listings?platform=Meesho&account=shop&type=makhana&search=MK
 * POST   /api/products/listings          { platform, account, productType, sku, ... }
 * PUT    /api/products/listings          { id, platform, productType, sku, ... }
 * DELETE /api/products/listings?id=...
 * Cross-account by design (both shops shown together, filterable).
 */
export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const data = await getListings({
      platform: searchParams.get('platform') || undefined,
      account: searchParams.get('account') || undefined,
      type: searchParams.get('type') || undefined,
      search: searchParams.get('search') || undefined,
    });
    return NextResponse.json({ success: true, ...data });
  } catch (error: any) {
    console.error('API Listings GET Error:', error);
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to fetch listings' },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const result = await upsertListing(body, 'manual');
    return NextResponse.json(
      { success: true, created: result.created, data: result.row },
      { status: result.created ? 201 : 200 },
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to save listing' },
      { status: 400 },
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ success: false, message: 'Listing id required' }, { status: 400 });
    }
    const row = await updateListing(body.id, body);
    return NextResponse.json({ success: true, data: row });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to update listing' },
      { status: 400 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const id = new URL(request.url).searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, message: 'Listing id required' }, { status: 400 });
    }
    const deleted = await deleteListing(id);
    if (!deleted) {
      return NextResponse.json({ success: false, message: 'Listing not found' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, message: error.message || 'Failed to delete listing' },
      { status: 500 },
    );
  }
}
