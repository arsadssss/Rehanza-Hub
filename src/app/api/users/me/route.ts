import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { sql } from '@/lib/db';
import bcrypt from 'bcryptjs';
import { ensureUserProfileColumns, type UserProfile } from '@/lib/user-profile';
import {
  EMAIL_CODE_RESEND_MS,
  EMAIL_CODE_TTL_MS,
  generateEmailCode,
  hashEmailCode,
  isVerificationEmailConfigured,
  sendVerificationEmail,
} from '@/lib/email-verification';

export const revalidate = 0;

/** Max stored photo size (~300 KB of base64 data-URL text). */
const MAX_PHOTO_CHARS = 300 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+]?[\d\s()-]{7,20}$/;

async function requireSessionUserId(): Promise<string | null> {
  const session = await getServerSession(authOptions);
  const id = (session?.user as { id?: string } | undefined)?.id;
  return id ? String(id) : null;
}

async function fetchProfile(userId: string, withExtras: boolean): Promise<UserProfile | null> {
  const rows = withExtras
    ? await sql`
        SELECT id, name, email, role, designation, phone, photo, pending_email
        FROM public.users WHERE id = ${userId} LIMIT 1
      `
    : await sql`
        SELECT id, name, email, role
        FROM public.users WHERE id = ${userId} LIMIT 1
      `;
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    name: row.name ?? '',
    email: row.email ?? '',
    role: row.role ?? '',
    designation: row.designation ?? null,
    phone: row.phone ?? null,
    photo: row.photo ?? null,
    pendingEmail: row.pending_email ?? null,
  };
}

/**
 * GET /api/users/me — current user's own profile.
 */
export async function GET() {
  try {
    const userId = await requireSessionUserId();
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }
    const extrasReady = await ensureUserProfileColumns();
    const profile = await fetchProfile(userId, extrasReady);
    if (!profile) {
      return NextResponse.json({ success: false, message: 'User record not found.' }, { status: 404 });
    }
    return NextResponse.json({ success: true, data: profile });
  } catch (error: any) {
    console.error('API Users Me GET Error:', error);
    return NextResponse.json({ success: false, message: 'Failed to fetch profile' }, { status: 500 });
  }
}

/**
 * PATCH /api/users/me — update own profile only.
 * Body (all optional, only provided fields change):
 * { name?, email?, designation?, phone?, photo? }  (photo/designation/phone may be null to clear)
 *
 * A different email is NOT applied here: with the current password it
 * becomes pending_email and a 6-digit code is emailed to the new
 * address. POST /api/users/me/verify-email applies it (and invalidates
 * old sessions) only after the code is entered. Sending the same
 * pending email again resends the code (60s cooldown).
 */
export async function PATCH(request: Request) {
  try {
    const userId = await requireSessionUserId();
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ success: false, message: 'Invalid request body.' }, { status: 400 });
    }

    const updates: Record<string, string | null> = {};
    let pendingEmailRequest: string | null = null;

    if ('name' in body) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name) {
        return NextResponse.json({ success: false, message: 'Name cannot be empty.' }, { status: 400 });
      }
      if (name.length > 100) {
        return NextResponse.json({ success: false, message: 'Name is too long.' }, { status: 400 });
      }
      updates.name = name;
    }

    if ('email' in body) {
      const email = typeof body.email === 'string' ? body.email.trim() : '';
      if (!EMAIL_RE.test(email) || email.length > 254) {
        return NextResponse.json({ success: false, message: 'Enter a valid email address.' }, { status: 400 });
      }
      // Uniqueness vs other users (login is by email, case-insensitive).
      const clash = await sql`
        SELECT id FROM public.users
        WHERE LOWER(email) = LOWER(${email}) AND id <> ${userId}
        LIMIT 1
      `;
      if (clash.length > 0) {
        return NextResponse.json(
          { success: false, message: 'This email is already used by another user.' },
          { status: 409 }
        );
      }
      const [current] = await sql`SELECT email, password FROM public.users WHERE id = ${userId} LIMIT 1`;
      if (current && String(current.email).toLowerCase() !== email.toLowerCase()) {
        const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
        if (!currentPassword || !(await bcrypt.compare(currentPassword, current.password))) {
          return NextResponse.json(
            { success: false, message: 'Enter your current password to change login email.' },
            { status: 400 }
          );
        }
      }
      if (current && String(current.email).toLowerCase() !== email.toLowerCase()) {
        pendingEmailRequest = email;
      }
    }

    if ('designation' in body) {
      if (body.designation === null || body.designation === '') {
        updates.designation = null;
      } else if (typeof body.designation === 'string' && body.designation.trim().length <= 100) {
        updates.designation = body.designation.trim();
      } else {
        return NextResponse.json(
          { success: false, message: 'Designation must be 100 characters or less.' },
          { status: 400 }
        );
      }
    }

    if ('phone' in body) {
      if (body.phone === null || body.phone === '') {
        updates.phone = null;
      } else if (typeof body.phone === 'string' && PHONE_RE.test(body.phone.trim())) {
        updates.phone = body.phone.trim();
      } else {
        return NextResponse.json(
          { success: false, message: 'Enter a valid phone number.' },
          { status: 400 }
        );
      }
    }

    if ('photo' in body) {
      if (body.photo === null || body.photo === '') {
        updates.photo = null;
      } else if (
        typeof body.photo === 'string' &&
        /^data:image\/(jpeg|png|webp);base64,/.test(body.photo) &&
        body.photo.length <= MAX_PHOTO_CHARS
      ) {
        updates.photo = body.photo;
      } else {
        return NextResponse.json(
          { success: false, message: 'Photo must be a JPEG/PNG/WebP image under 300 KB.' },
          { status: 400 }
        );
      }
    }

    if (Object.keys(updates).length === 0 && !pendingEmailRequest) {
      return NextResponse.json({ success: false, message: 'Nothing to update.' }, { status: 400 });
    }

    const extrasReady = await ensureUserProfileColumns();
    let warning: string | undefined;
    const extraKeys = ['designation', 'phone', 'photo'].filter((k) => k in updates);
    if (!extrasReady && extraKeys.length > 0) {
      // Columns could not be created (e.g. DB user lacks ALTER permission).
      // Save base fields if present, and tell the client extras were not saved.
      const baseKeys = Object.keys(updates).filter((k) => !extraKeys.includes(k));
      if (baseKeys.length === 0 && !pendingEmailRequest) {
        return NextResponse.json(
          {
            success: false,
            message:
              'Profile fields are not ready on the database yet. Please ask the admin to run the profile columns SQL.',
          },
          { status: 503 }
        );
      }
      for (const k of extraKeys) delete updates[k];
      warning =
        'Profile saved, but designation/phone/photo could not be saved yet (database columns pending).';
    }
    if (Object.keys(updates).length > 0) await applyUpdates(userId, updates);

    // Email change: store as pending + email a verification code.
    // The login email itself changes only in verify-email.
    let emailVerification: { pendingEmail: string; expiresAt: string } | null = null;
    if (pendingEmailRequest) {
      if (!extrasReady) {
        warning = [warning, 'Email change could not start yet (database columns pending).']
          .filter(Boolean)
          .join(' ');
      } else if (!isVerificationEmailConfigured()) {
        // Fail closed: no mailer configured, so the email stays unchanged.
        warning = [
          warning,
          'Email was not changed: verification email is not configured on the server yet (RESEND_API_KEY / EMAIL_FROM).',
        ]
          .filter(Boolean)
          .join(' ');
      } else {
        const [pending] = await sql`
          SELECT pending_email, pending_email_expires_at, pending_email_sent_at
          FROM public.users WHERE id = ${userId} LIMIT 1
        `;
        const sentAt = pending?.pending_email_sent_at
          ? new Date(pending.pending_email_sent_at).getTime()
          : 0;
        const samePending =
          pending?.pending_email &&
          String(pending.pending_email).toLowerCase() === pendingEmailRequest.toLowerCase();
        if (samePending && Date.now() - sentAt < EMAIL_CODE_RESEND_MS) {
          emailVerification = {
            pendingEmail: pendingEmailRequest,
            expiresAt: new Date(pending.pending_email_expires_at).toISOString(),
          };
          warning = [warning, 'A verification code was already sent. Please wait a minute before resending.']
            .filter(Boolean)
            .join(' ');
        } else {
          const code = generateEmailCode();
          const expiresAt = new Date(Date.now() + EMAIL_CODE_TTL_MS);
          await sql`
            UPDATE public.users
            SET pending_email = ${pendingEmailRequest},
                pending_email_code_hash = ${hashEmailCode(userId, pendingEmailRequest, code)},
                pending_email_expires_at = ${expiresAt.toISOString()},
                pending_email_attempts = 0,
                pending_email_sent_at = NOW()
            WHERE id = ${userId}
          `;
          if (await sendVerificationEmail(pendingEmailRequest, code)) {
            emailVerification = { pendingEmail: pendingEmailRequest, expiresAt: expiresAt.toISOString() };
          } else {
            await sql`
              UPDATE public.users
              SET pending_email = NULL, pending_email_code_hash = NULL,
                  pending_email_expires_at = NULL, pending_email_attempts = 0,
                  pending_email_sent_at = NULL
              WHERE id = ${userId}
            `;
            warning = [warning, 'Email was not changed: the verification email could not be sent. Please try again.']
              .filter(Boolean)
              .join(' ');
          }
        }
      }
    }

    const profile = await fetchProfile(userId, extrasReady);
    return NextResponse.json({
      success: true,
      data: profile,
      ...(warning ? { warning } : {}),
      ...(emailVerification ? { emailVerification } : {}),
    });
  } catch (error: any) {
    console.error('API Users Me PATCH Error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to update profile.' },
      { status: 500 }
    );
  }
}
async function applyUpdates(userId: string, updates: Record<string, string | null>) {
  const keys = Object.keys(updates);
  const setClause = keys.map((k, i) => `${k} = $${i + 1}`).join(', ');
  const params = [...keys.map((k) => updates[k]), userId];
  await sql(`UPDATE public.users SET ${setClause} WHERE id = $${keys.length + 1}`, params);
}
