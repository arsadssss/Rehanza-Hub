import { sql } from '@/lib/db';

/**
 * Idempotent, self-applying profile + account-security columns for
 * public.users. Follows the repo's existing ensure* migration pattern:
 * API routes (and the auth callbacks) call this before reading/writing
 * the columns.
 *
 * Equivalent manual SQL (only needed if the DB user cannot ALTER):
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS designation TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS phone TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS photo TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 1;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_code_hash TEXT;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_expires_at TIMESTAMPTZ;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_attempts INT NOT NULL DEFAULT 0;
 *   ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_sent_at TIMESTAMPTZ;
 *
 * session_version is embedded in every JWT at sign-in. Bumping it (on
 * password change or verified email change) makes every previously
 * issued JWT fail the check in src/lib/auth.ts, so old sessions are
 * rejected server-side instead of living until JWT expiry.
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
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS session_version INT NOT NULL DEFAULT 1`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email TEXT`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_code_hash TEXT`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_expires_at TIMESTAMPTZ`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_attempts INT NOT NULL DEFAULT 0`;
        await sql`ALTER TABLE public.users ADD COLUMN IF NOT EXISTS pending_email_sent_at TIMESTAMPTZ`;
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
  /** New login email waiting for its verification code, if any. */
  pendingEmail: string | null;
}
