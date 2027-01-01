import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

export const revalidate = 0;

let wholesaleSchemaReady: Promise<void> | null = null;
function ensureWholesaleColumns() {
  wholesaleSchemaReady ??= (async () => {
    await sql`ALTER TABLE wholesale_prices ADD COLUMN IF NOT EXISTS sku TEXT`;
    await sql`ALTER TABLE wholesale_prices ADD COLUMN IF NOT EXISTS unit TEXT NOT NULL DEFAULT 'units'`;
    await sql`ALTER TABLE wholesale_prices ADD COLUMN IF NOT EXISTS gst_rate NUMERIC NOT NULL DEFAULT 0`;
  })().catch(() => { wholesaleSchemaReady = null; });
  return wholesaleSchemaReady;
}

/**
 * GET /api/wholesale
 * Returns wholesale pricing tiers for the active account with search, sort, and pagination.
 */
export async function GET(request: Request) {
  try {
    await ensureWholesaleColumns();
    const { searchParams } = new URL(request.url);
    const accountId = request.headers.get("x-account-id");

    if (!accountId) {
      return NextResponse.json({ success: false, message: "Account context missing" }, { status: 400 });
    }

    const search = searchParams.get('search') || '';
    const sort = searchParams.get('sort') || 'latest';
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get('pageSize') || '10', 10) || 10));
    const offset = (page - 1) * pageSize;

    // Build dynamic where clause components
    let whereClauses = ['account_id = $1'];
    let params: any[] = [accountId];
    let paramIndex = 2;

    if (search) {
      whereClauses.push(`product_name ILIKE $${paramIndex}`);
      params.push(`%${search}%`);
      paramIndex++;
    }

    const whereString = `WHERE ${whereClauses.join(' AND ')}`;

    // Handle sorting logic
    let orderClause = 'ORDER BY created_at DESC';
    if (sort === 'price_asc') orderClause = 'ORDER BY wholesale_price ASC';
    else if (sort === 'price_desc') orderClause = 'ORDER BY wholesale_price DESC';
    else if (sort === 'qty_desc') orderClause = 'ORDER BY min_quantity DESC';

    // Fetch Count
    const countQuery = `SELECT COUNT(*) FROM wholesale_prices ${whereString}`;
    const totalRes = await sql(countQuery, params);
    const total = Number(totalRes[0]?.count || 0);

    // Fetch Data
    const dataQuery = `
      SELECT 
        id, 
        product_name, sku, unit, gst_rate,
        min_quantity, 
        wholesale_price, 
        (SELECT name FROM users WHERE id = created_by) as added_by,
        created_at
      FROM wholesale_prices
      ${whereString}
      ${orderClause}
      LIMIT ${pageSize} OFFSET ${offset}
    `;
    
    const tiers = await sql(dataQuery, params);

    const [accountRow] = await sql`SELECT name FROM accounts WHERE id = ${accountId} LIMIT 1`;
    return NextResponse.json({
      success: true,
      accountName: accountRow?.name || null,
      tiers: (tiers || []).map((t: any) => ({
        ...t,
        wholesale_price: Number(t.wholesale_price || 0)
      })),
      pagination: {
        total,
        page,
        pageSize,
        totalPages: Math.ceil(total / pageSize)
      }
    });

  } catch (error: any) {
    console.error("Wholesale GET API Error:", error);
    return NextResponse.json({ success: false, message: "Failed to fetch wholesale data" }, { status: 500 });
  }
}

/**
 * POST /api/wholesale
 * Creates a new wholesale tier.
 */
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const accountId = request.headers.get("x-account-id");
    
    if (!session || !session.user?.id || !accountId) {
      return NextResponse.json({ success: false, message: "Unauthorized access" }, { status: 401 });
    }

    const body = await request.json();
    await ensureWholesaleColumns();
    const { product_name, min_quantity, wholesale_price, sku, unit, gst_rate } = body;

    if (!product_name || product_name.trim() === "") {
      return NextResponse.json({ success: false, message: "Product name is required" }, { status: 400 });
    }
    if (min_quantity === undefined || Number(min_quantity) <= 0) {
      return NextResponse.json({ success: false, message: "Minimum quantity must be greater than 0" }, { status: 400 });
    }
    if (wholesale_price === undefined || Number(wholesale_price) <= 0) {
      return NextResponse.json({ success: false, message: "Wholesale price must be greater than 0" }, { status: 400 });
    }

    const existing = await sql`
      SELECT id FROM wholesale_prices 
      WHERE account_id = ${accountId} 
      AND LOWER(product_name) = LOWER(${product_name.trim()}) 
      AND min_quantity = ${min_quantity}
    `;

    if (existing.length > 0) {
      return NextResponse.json({ success: false, message: "Duplicate tier for this product and quantity" }, { status: 409 });
    }

    const result = await sql`
      INSERT INTO wholesale_prices (product_name, sku, unit, gst_rate, min_quantity, wholesale_price, account_id, created_by)
      VALUES (${product_name.trim()}, ${sku?.trim() || null}, ${unit?.trim() || 'units'}, ${Number(gst_rate) || 0}, ${min_quantity}, ${wholesale_price}, ${accountId}, ${session.user.id})
      RETURNING *;
    `;

    return NextResponse.json({ success: true, data: result[0] }, { status: 201 });

  } catch (error: any) {
    console.error("Wholesale POST API Error:", error);
    return NextResponse.json({ success: false, message: "Failed to create wholesale tier" }, { status: 500 });
  }
}

/**
 * DELETE /api/wholesale
 */
export async function DELETE(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) return NextResponse.json({ success: false, message: "Unauthorized access" }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    const accountId = request.headers.get("x-account-id");

    if (!id || !accountId) {
      return NextResponse.json({ success: false, message: "ID and Account context required" }, { status: 400 });
    }

    const result = await sql`
      DELETE FROM wholesale_prices 
      WHERE id = ${id} 
      AND account_id = ${accountId}
      RETURNING id;
    `;

    if (result.length === 0) {
      return NextResponse.json({ success: false, message: "Tier not found or access denied" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Wholesale tier deleted successfully" });

  } catch (error: any) {
    console.error("Wholesale DELETE API Error:", error);
    return NextResponse.json({ success: false, message: "Failed to delete tier" }, { status: 500 });
  }
}


/**
 * PUT /api/wholesale
 * Updates a wholesale tier in the active account.
 */
export async function PUT(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const accountId = request.headers.get("x-account-id");
    if (!session || !session.user?.id || !accountId) {
      return NextResponse.json({ success: false, message: "Unauthorized access" }, { status: 401 });
    }
    const body = await request.json();
    await ensureWholesaleColumns();
    const { id, product_name, min_quantity, wholesale_price, sku, unit, gst_rate } = body;
    if (!id || !product_name?.trim() || Number(min_quantity) <= 0 || Number(wholesale_price) <= 0) {
      return NextResponse.json({ success: false, message: "Valid id, product name, quantity and price are required" }, { status: 400 });
    }
    const duplicate = await sql`
      SELECT id FROM wholesale_prices
      WHERE account_id = ${accountId} AND id <> ${id}
        AND LOWER(product_name) = LOWER(${product_name.trim()})
        AND min_quantity = ${min_quantity}
      LIMIT 1`;
    if (duplicate.length) {
      return NextResponse.json({ success: false, message: "Duplicate tier for this product and quantity" }, { status: 409 });
    }
    const result = await sql`
      UPDATE wholesale_prices
      SET product_name = ${product_name.trim()}, sku = ${sku?.trim() || null}, unit = ${unit?.trim() || 'units'}, gst_rate = ${Number(gst_rate) || 0}, min_quantity = ${min_quantity}, wholesale_price = ${wholesale_price}
      WHERE id = ${id} AND account_id = ${accountId}
      RETURNING *`;
    if (!result.length) return NextResponse.json({ success: false, message: "Tier not found or access denied" }, { status: 404 });
    return NextResponse.json({ success: true, data: result[0] });
  } catch (error: any) {
    console.error("Wholesale PUT API Error:", error);
    return NextResponse.json({ success: false, message: "Failed to update wholesale tier" }, { status: 500 });
  }
}
