import { NextResponse } from "next/server";
import { getCanonicalAccounts } from "@/lib/account-canonical";

/**
 * Both canonical shops always come back — Rehanza Shop and Rehanza
 * Lifestyle — even when the DB account row carries an alias name
 * (RehanzaHome, rehanzacollection, ...). `name`/`label` hold the
 * canonical label; the original row name stays in `accountName`, and
 * `aliasIds` lists every account id in the group so data scope covers
 * alias rows. Unmapped accounts (e.g. Cosmetics) are returned separately
 * with `unmapped: true` — never merged into a shop, never hidden.
 */
export async function GET() {
  try {
    const accounts = await getCanonicalAccounts();

    return NextResponse.json({
      success: true,
      data: accounts,
      activeAccount: accounts.find((a) => a.canonical === "shop") || accounts[0] || null
    });
  } catch (error) {
    console.error("Accounts fetch error:", error);
    return NextResponse.json(
      { success: false, error: "Failed to fetch accounts" },
      { status: 500 }
    );
  }
}
