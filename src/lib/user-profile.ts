import { sql } from '@/lib/db';

/**
 * Idempotent, self-applying profile columns for public.users.
 * Follows the repo's existing ensure* migration pattern
 * (see src/lib/meesho/migration.ts, src/lib/inventory/inventory-migration.ts):
 * API routes call this before reading/writing the columns.
 *
 * Equivalent manual SQL (only needed if the DB user cannot ALTER):
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS designation TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS photo TEXT;
 *
 * Returns true when the columns are available. On failure it returns
 * false (and clears the cache so a later request retries) so callers
 * can degrade to the base columns instead of crashing.
 */
let ensurePromise: Promise<boolean> | null = null;

export function ensureUserProfileColumns(): Promise<boolean> {
  if (!ensurePromise) {
    ensurePromise = (async () => {
      try {
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS designation TEXT`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS photo TEXT`;
        return true;
      } catch (error) {
        console.error('ensureUserProfileColumns failed:', error);
        ensurePromise = null;
        return false;
      }
    })();
  }
  return ensurePromise;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: string;
  designation: string | null;
  phone: string | null;
  photo: string | null;
}
