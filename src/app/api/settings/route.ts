import { sql } from '@/lib/db';
import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { requirePrivilegedUser, requireSessionUser } from '@/lib/auth-guard';

export const revalidate = 0;

export async function GET() {
  // QA-04: signed-in only, and other users' personal preferences are
  // never returned (previously every user_preferences_* row leaked).
  const guard = await requireSessionUser();
  if (guard.response) return guard.response;
  try {
    const session = await getServerSession(authOptions).catch(() => null);
    const userId = (session?.user as any)?.id || session?.user?.email;

    const settings = await sql`SELECT setting_key, setting_value FROM app_settings`;
    const formattedSettings = settings.reduce((acc: any, { setting_key, setting_value }: any) => {
        if (
          String(setting_key).startsWith('user_preferences_') &&
          setting_key !== `user_preferences_${userId}`
        ) {
          return acc;
        }
        acc[setting_key] = setting_value;
        return acc;
    }, {} as Record<string, any>);

    // If the authenticated user has a personalized preference, apply it
    if (userId && formattedSettings[`user_preferences_${userId}`]) {
      formattedSettings.preferences = formattedSettings[`user_preferences_${userId}`];
    }

    if (formattedSettings.preferences && typeof formattedSettings.preferences === "object") {
      formattedSettings.preferences = { ...formattedSettings.preferences, theme: "classic" };
    }
    return NextResponse.json(formattedSettings);
  } catch (error: any) {
    console.error("API Settings GET Error:", error);
    return NextResponse.json({ message: "Failed to fetch settings", error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
    try {
        const session = await getServerSession(authOptions).catch(() => null);
        const userId = (session?.user as any)?.id || session?.user?.email;

        const body = await request.json();
        const { key } = body;
        const value = key === "preferences" && body.value && typeof body.value === "object"
          ? { ...body.value, theme: "classic" }
          : body.value;

        const allowedKeys = ['business_config', 'platform_charges', 'profit_rules', 'return_rules', 'inventory_settings', 'preferences', 'sidebar_config'];
        if (!key || value === undefined || !allowedKeys.includes(key)) {
            return NextResponse.json({ message: 'Setting key and value are required' }, { status: 400 });
        }
        // QA-18: numeric rules are validated server-side too. Blank/null
        // charge = not configured; negatives and >100% are rejected.
        const numericError = validateNumericSettings(key, value);
        if (numericError) {
            return NextResponse.json({ message: numericError }, { status: 400 });
        }
        if (JSON.stringify(value)?.length > 100000) {
            return NextResponse.json({ message: 'Setting value is too large' }, { status: 400 });
        }
        if (!session?.user) {
            return NextResponse.json({ message: 'Unauthorized' }, { status: 401 });
        }
        // QA-04: global settings are Owner/Admin only; 'preferences'
        // stays per-user for any signed-in user.
        if (key !== 'preferences') {
            const guard = await requirePrivilegedUser();
            if (guard.response) return guard.response;
        }
        
        // If updating preferences and user is authenticated, save per-user preference
        if (key === 'preferences' && userId) {
            await sql`
                INSERT INTO app_settings (setting_key, setting_value)
                VALUES (${'user_preferences_' + userId}, ${JSON.stringify(value)})
                ON CONFLICT (setting_key)
                DO UPDATE SET setting_value = EXCLUDED.setting_value;
            `;
        }

        if (key === 'preferences' && userId) {
            return NextResponse.json({ setting_key: 'preferences', setting_value: value });
        }
        const result = await sql`
            INSERT INTO app_settings (setting_key, setting_value)
            VALUES (${key}, ${JSON.stringify(value)})
            ON CONFLICT (setting_key)
            DO UPDATE SET setting_value = EXCLUDED.setting_value
            RETURNING *;
        `;
        return NextResponse.json(result[0]);
    } catch (error: any) {
        console.error("API Settings POST Error:", error);
        return NextResponse.json({ message: 'Failed to save settings', error: error.message }, { status: 500 });
    }
}

function validateNumericSettings(key: string, value: any): string | null {
    const check = (v: any, max: number, label: string): string | null => {
        if (v === null || v === undefined || v === '') return null; // not configured
        const n = Number(v);
        if (!Number.isFinite(n) || n < 0 || n > max) return `${label} must be between 0 and ${max}`;
        return null;
    };
    if (key === 'platform_charges' && value && typeof value === 'object') {
        for (const [platform, charges] of Object.entries<any>(value)) {
            if (!charges || typeof charges !== 'object') continue;
            const err =
                check(charges.commission, 100, `${platform} commission %`) ||
                check(charges.collectionFee, 100, `${platform} collection fee %`) ||
                check(charges.fixedFee, 100000, `${platform} fixed fee`) ||
                check(charges.shippingFee, 100000, `${platform} shipping fee`);
            if (err) return err;
        }
    }
    if (key === 'profit_rules' && value && typeof value === 'object') {
        return check(value.defaultMargin, 100000, 'Default margin') ||
            check(value.packingCost, 100000, 'Packing cost') ||
            check(value.promoAdsCost, 100000, 'Promo & ads cost');
    }
    if (key === 'return_rules' && value && typeof value === 'object') {
        return check(value.restockableFixedLoss, 100000, 'Return fixed loss');
    }
    if (key === 'inventory_settings' && value && typeof value === 'object') {
        return check(value.defaultLowStockThreshold, 100000, 'Low stock threshold');
    }
    if (key === 'business_config' && value && typeof value === 'object') {
        return check(value.gstRate, 100, 'GST rate %');
    }
    return null;
}
