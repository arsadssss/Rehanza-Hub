import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/auth";

export const revalidate = 0;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);

  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
  const pageSize = Math.min(100, Math.max(1, parseInt(searchParams.get('pageSize') || '10', 10) || 10));
  const range = searchParams.get('range') || 'all';
  const userId = searchParams.get('user');
  const searchTerm = searchParams.get('search');
  const offset = Math.max(0, (page - 1) * pageSize);

  try {
    let whereClauses = ['e.is_deleted = false'];
    let params: any[] = [];
    let paramIndex = 1;

    if (userId && userId !== 'all') {
        whereClauses.push(`e.created_by = $${paramIndex++}`);
        params.push(userId);
    }

    const istToday = `(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date`;
    if (range === 'today') {
        whereClauses.push(`e.expense_date = ${istToday}`);
    } else if (range === '7d') {
        whereClauses.push(`e.expense_date >= ${istToday} - INTERVAL '6 days' AND e.expense_date <= ${istToday}`);
    } else if (range === '30d') {
        whereClauses.push(`e.expense_date >= ${istToday} - INTERVAL '29 days' AND e.expense_date <= ${istToday}`);
    } else if (range === 'month') {
        whereClauses.push(`e.expense_date >= DATE_TRUNC('month', ${istToday}) AND e.expense_date <= ${istToday}`);
    }

    if (searchTerm) {
        whereClauses.push(`e.description ILIKE $${paramIndex++}`);
        params.push(`%${searchTerm}%`);
    }

    const whereString = `WHERE ${whereClauses.join(' AND ')}`;
    
    const dataQuery = `
        SELECT 
            e.*, 
            cu.name AS created_by_name, 
            uu.name AS updated_by_name 
        FROM business_expenses e 
        LEFT JOIN users cu ON e.created_by = cu.id 
        LEFT JOIN users uu ON e.updated_by = uu.id 
        ${whereString} 
        ORDER BY e.expense_date DESC, e.created_at DESC
        LIMIT ${pageSize} OFFSET ${offset}
    `;
    const countQuery = `SELECT COUNT(*) AS count, COALESCE(SUM(e.amount),0) AS total, COALESCE(MAX(e.amount),0) AS biggest, COALESCE(AVG(e.amount),0) AS average FROM business_expenses e ${whereString}`;
    
    const [data, countResult] = await Promise.all([
        sql(dataQuery, params),
        sql(countQuery, params),
    ]);

    const formattedData = (data || []).map((e: any) => ({
        ...e,
        amount: Number(e.amount || 0)
    }));

    const totalCount = Number(countResult[0]?.count || 0);

    return NextResponse.json({ 
        data: formattedData, 
        count: totalCount,
        summary: {
            total: Number(countResult[0]?.total || 0),
            biggest: Number(countResult[0]?.biggest || 0),
            average: Number(countResult[0]?.average || 0),
        },
        page,
        pageSize,
        totalPages: Math.ceil(totalCount / pageSize)
    });

  } catch (error: any) {
    console.error("API Expenses GET Error:", error);
    return NextResponse.json({ message: 'Failed to fetch expenses', error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

        const body = await request.json();
        const { description, amount, expense_date, allowDuplicate } = body;
        if (!description || amount === undefined || amount === null || amount === '' || !Number.isFinite(Number(amount)) || Number(amount) === 0 || !expense_date) {
            return NextResponse.json({ message: 'Missing required fields' }, { status: 400 });
        }
        
        if (!allowDuplicate) {
            const dup = await sql`
                SELECT id FROM business_expenses
                WHERE is_deleted = false AND LOWER(TRIM(description)) = LOWER(TRIM(${description}))
                  AND amount = ${amount} AND expense_date = ${expense_date}
                LIMIT 1`;
            if (dup.length) return NextResponse.json({ duplicate: true, message: 'This expense is already added (duplicate)' }, { status: 409 });
        }
        const result = await sql`
            INSERT INTO business_expenses (description, amount, expense_date, created_by, created_at)
            VALUES (${description}, ${amount}, ${expense_date}, ${session.user.id}, NOW())
            RETURNING *;
        `;
        return NextResponse.json(result[0], { status: 201 });
    } catch (error: any) {
        console.error("API Expenses POST Error:", error);
        return NextResponse.json({ message: 'Failed to create expense', error: error.message }, { status: 500 });
    }
}

export async function PUT(request: Request) {
    try {
        const session = await getServerSession(authOptions);
        if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });

        const body = await request.json();
        const { id, description, amount, expense_date, allowDuplicate } = body;
        if (!id) return NextResponse.json({ message: 'ID is required' }, { status: 400 });
        if (!description || !Number.isFinite(Number(amount)) || Number(amount) === 0 || !expense_date) return NextResponse.json({ message: 'Missing required fields' }, { status: 400 });
        if (!allowDuplicate) {
            const dup = await sql`
                SELECT id FROM business_expenses
                WHERE is_deleted = false AND id <> ${id}
                  AND LOWER(TRIM(description)) = LOWER(TRIM(${description}))
                  AND amount = ${amount} AND expense_date = ${expense_date}
                LIMIT 1`;
            if (dup.length) return NextResponse.json({ duplicate: true, message: 'This expense is already added (duplicate)' }, { status: 409 });
        }

        const result = await sql`
            UPDATE business_expenses
            SET 
                description = ${description}, 
                amount = ${amount}, 
                expense_date = ${expense_date},
                updated_by = ${session.user.id},
                updated_at = NOW()
            WHERE id = ${id}
            RETURNING *;
        `;
        if (result.length === 0) return NextResponse.json({ message: 'Expense not found' }, { status: 404 });
        return NextResponse.json(result[0]);
    } catch (error: any) {
        console.error("API Expenses PUT Error:", error);
        return NextResponse.json({ message: 'Failed to update expense', error: error.message }, { status: 500 });
    }
}

export async function DELETE(request: Request) {
    const session = await getServerSession(authOptions);
    if (!session) return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ message: 'ID is required' }, { status: 400 });

    try {
        const result = await sql`
            UPDATE business_expenses SET is_deleted = true 
            WHERE id = ${id}
            RETURNING id;
        `;
        if (result.length === 0) return NextResponse.json({ message: 'Expense not found' }, { status: 404 });
        return NextResponse.json({ message: 'Expense deleted' });
    } catch (error: any) {
        return NextResponse.json({ message: 'Failed to delete expense', error: error.message }, { status: 500 });
    }
}
