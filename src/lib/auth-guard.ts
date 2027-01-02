import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';

/**
 * Server-side authorization for destructive / privileged API routes
 * (QA-04, audit batch 2).
 *
 * Middleware only proves "someone is signed in" — it does not check
 * WHO. Routes that delete data or change global settings must call
 * requirePrivilegedUser() themselves.
 *
 * A user is privileged when either:
 *   - users.role is Owner / Admin (case-insensitive), or
 *   - their email is listed in the CRM_OWNER_EMAILS env var
 *     (comma-separated).
 * The role/email are re-read from the database by session user id, so
 * a stale or forged JWT claim alone is never enough.
 *
 * Bootstrap: the role column is free text and there is no role-editing
 * UI yet. If NO user in the database is privileged and
 * CRM_OWNER_EMAILS is unset, any signed-in user is allowed (with a
 * server warning) so the owner is not locked out of his own tools.
 * As soon as one user has role 'Owner'/'Admin' (or the env var is
 * set) the check becomes strict for everyone else.
 */

const PRIVILEGED_ROLES = new Set([
  'owner',
  'admin',
  'administrator',
  'superadmin',
  'super admin',
]);

export interface GuardUser {
  id: string;
  email: string;
  role: string;
  /** True when access came from the no-privileged-user bootstrap. */
  bootstrap?: boolean;
}

type GuardResult =
  | { user: GuardUser; response?: undefined }
  | { user?: undefined; response: NextResponse };

function deny(status: number, message: string): GuardResult {
  return {
    response: NextResponse.json({ success: false, message }, { status }),
  };
}

function ownerEmails(): string[] {
  return String(process.env.CRM_OWNER_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

function isPrivileged(email: string, role: string): boolean {
  if (PRIVILEGED_ROLES.has(String(role || '').trim().toLowerCase())) return true;
  return ownerEmails().includes(String(email || '').trim().toLowerCase());
}

/** Any signed-in user (session only, no DB round trip). */
export async function requireSessionUser(): Promise<GuardResult> {
  const session = await getServerSession(authOptions).catch(() => null);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return deny(401, 'Unauthorized');
  return {
    user: {
      id: String(id),
      email: String(session?.user?.email || ''),
      role: String((session?.user as { role?: string } | undefined)?.role || ''),
    },
  };
}

/** Owner/Admin only, verified against the users table. Fails closed. */
export async function requirePrivilegedUser(): Promise<GuardResult> {
  const session = await getServerSession(authOptions).catch(() => null);
  const id = (session?.user as { id?: string } | undefined)?.id;
  if (!id) return deny(401, 'Unauthorized');

  let row: any;
  try {
    const rows = await sql`
      SELECT id, email, role FROM public.users WHERE id = ${String(id)} LIMIT 1`;
    row = rows[0];
  } catch (error) {
    console.error('requirePrivilegedUser: user lookup failed', error);
    return deny(503, 'Authorization check failed. Please try again.');
  }
  if (!row) return deny(401, 'Unauthorized');

  const user: GuardUser = {
    id: String(row.id),
    email: String(row.email || ''),
    role: String(row.role || ''),
  };
  if (isPrivileged(user.email, user.role)) return { user };

  // Bootstrap: nobody is privileged yet (see header). Allow, but log
  // loudly so the missing Owner/Admin role is visible in server logs.
  try {
    if (!ownerEmails().length) {
      const rows = await sql`
        SELECT COUNT(*)::int AS c FROM public.users
        WHERE LOWER(TRIM(COALESCE(role, ''))) IN
          ('owner', 'admin', 'administrator', 'superadmin', 'super admin')`;
      if (Number(rows[0]?.c || 0) === 0) {
        console.warn(
          `requirePrivilegedUser: no Owner/Admin user configured; allowing signed-in user ${user.email || user.id}. ` +
            `Set users.role to 'Owner' or CRM_OWNER_EMAILS to enforce this check.`,
        );
        return { user: { ...user, bootstrap: true } };
      }
    }
  } catch (error) {
    console.error('requirePrivilegedUser: bootstrap check failed', error);
    return deny(503, 'Authorization check failed. Please try again.');
  }

  return deny(403, 'Forbidden: this action needs an Owner/Admin account.');
}
