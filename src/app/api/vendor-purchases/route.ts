import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';

export const revalidate = 0;

/**
 * POST /api/vendor-purchases
 * Records a new purchase and injects account context.
 */
export async function POST(request: Request) {
    try {
        const body = await request.json();
        const accountId = request.headers.get("x-account-id");
        const { vendor_id, product_name, quantity, cost_per_unit, purchase_date, description } = body;
        
        if (!vendor_id || !product_name || !quantity || !cost_per_unit || !purchase_date || !accountId) {
            return NextResponse.json({ message: 'Missing required fields or account' }, { status: 400 });
        }

        const result = await sql`
            INSERT INTO vendor_purchases (vendor_id, product_name, quantity, cost_per_unit, total_amount, purchase_date, description, account_id)
            VALUES (${vendor_id}, ${product_name}, ${quantity}, ${cost_per_unit}, ${Number(quantity) * Number(cost_per_unit)}, ${purchase_date}, ${description}, ${accountId})
            RETURNING *;
        `;
        
        return NextResponse.json(result[0], { status: 201 });
    } catch (error: any) {
        console.error("API Vendor Purchase POST error:", error);
        return NextResponse.json({ message: 'Failed to create purchase', error: error.message }, { status: 500 });
    }
}

/**
 * PUT /api/vendor-purchases
 * Updates an existing purchase, restricted by account isolation.
 */
export async function PUT(request: Request) {
    try {
        const body = await request.json();
        const accountId = request.headers.get("x-account-id");
        const { id, vendor_id, product_name, quantity, cost_per_unit, purchase_date, description } = body;
        
        if (!id || !accountId) {
            return NextResponse.json({ message: 'ID and Account are required' }, { status: 400 });
        }

        const result = await sql`
            UPDATE vendor_purchases
            SET vendor_id = ${vendor_id}, product_name = ${product_name}, quantity = ${quantity}, cost_per_unit = ${cost_per_unit}, total_amount = ${Number(quantity) * Number(cost_per_unit)}, purchase_date = ${purchase_date}, description = ${description}
            WHERE id = ${id} AND account_id = ${accountId} AND is_deleted = false
            RETURNING *;
        `;

        if (result.length === 0) {
            return NextResponse.json({ message: 'Purchase not found or access denied' }, { status: 404 });
        }
        
        return NextResponse.json(result[0]);
    } catch (error: any) {
        console.error("API Vendor Purchase PUT error:", error);
        return NextResponse.json({ message: 'Failed to update purchase', error: error.message }, { status: 500 });
    }
}

/**
 * DELETE /api/vendor-purchases
 * Soft-deletes a purchase, strictly scoped by account.
 */
export async function DELETE(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const id = searchParams.get('id');
        const accountId = request.headers.get("x-account-id");
        
        if (!id || !accountId) {
            return NextResponse.json({ message: 'ID and Account are required' }, { status: 400 });
        }

        const result = await sql`
            UPDATE vendor_purchases 
            SET is_deleted = true 
            WHERE id = ${id} AND account_id = ${accountId} 
            RETURNING id;
        `;
        
        if (result.length === 0) {
            return NextResponse.json({ message: 'Purchase not found or access denied' }, { status: 404 });
        }
        
        return NextResponse.json({ message: 'Purchase deleted' });
    } catch (error: any) {
        console.error("API Vendor Purchase DELETE error:", error);
        return NextResponse.json({ message: 'Failed to delete purchase', error: error.message }, { status: 500 });
    }
}
