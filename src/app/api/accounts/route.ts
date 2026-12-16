import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export async function GET() {
  try {
    const accounts = await sql`
      SELECT id, name
      FROM accounts
      WHERE name ~* '^\s*rehanza\s*$' OR name ~* 'shop|lifestyle|home|official'
      ORDER BY (CASE WHEN name ILIKE '%rehanza%' OR name ILIKE '%fashion%' THEN 0 ELSE 1 END), name ASC
    `;

    return NextResponse.json({
      success: true,
      data: accounts,
      activeAccount: accounts[0] || null
    });
  } catch (error) {
    console.error("Accounts fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch accounts" },
      { status: 500 }
    );
  }
}