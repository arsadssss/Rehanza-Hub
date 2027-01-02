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
