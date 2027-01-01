import { NextResponse } from "next/server";
import { sql } from "@/lib/db";

export async function GET() {
  try {
    const accounts = await sql`
      SELECT id, name
      FROM accounts
      WHERE LOWER(TRIM(name)) IN ('rehanza', 'rehanza shop', 'rehanza lifestyle')
      ORDER BY CASE WHEN LOWER(TRIM(name)) IN ('rehanza', 'rehanza shop') THEN 0 ELSE 1 END, name ASC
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