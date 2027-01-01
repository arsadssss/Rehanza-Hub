import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions, invalidateSessionCache } from '@/lib/auth';
import { sql } from '@/lib/db';
import { ensureUserProfileColumns } from '@/lib/user-profile';
import { EMAIL_CODE_MAX_ATTEMPTS, emailCodeMatches } from '@/lib/email-verification';

export const revalidate = 0;

/**
 * POST /api/users/me/verify-email { code }
 * Applies the pending login email after the emailed code is entered,
 * clears the pending state and bumps session_version so every session
 * issued before the change (including this one) is rejected — the
 * client signs out and the user signs in again with the new email.
 */
export async function POST(request: Request) {
  try {
    const session = await getServerSession(authOptions);
    const userId = (session?.user as { id?: string } | undefined)?.id;
    if (!userId) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const code = typeof body?.code === 'string' ? body.code.trim() : '';
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { success: false, message: 'Enter the 6-digit code sent to your new email.' },
        { status: 400 },
      );
    }

    if (!(await ensureUserProfileColumns())) {
      return NextResponse.json(
        { success: false, message: 'Email verification is not ready on the database yet.' },
        { status: 503 },
      );
    }

    const [row] = await sql`
      SELECT pending_email, pending_email_code_hash, pending_email_expires_at, pending_email_attempts
      FROM public.users WHERE id = ${userId} LIMIT 1
    `;
    if (!row?.pending_email || !row.pending_email_code_hash) {
      return NextResponse.json(
        { success: false, message: 'No email change is waiting for verification.' },
        { status: 400 },
      );
    }
    if (
      !row.pending_email_expires_at ||
      new Date(row.pending_email_expires_at).getTime() < Date.now()
    ) {
      return NextResponse.json(
        { success: false, message: 'This code has expired. Save your profile again to get a new code.' },
        { status: 400 },
      );
    }
    if (Number(row.pending_email_attempts || 0) >= EMAIL_CODE_MAX_ATTEMPTS) {
      return NextResponse.json(
        { success: false, message: 'Too many wrong codes. Save your profile again to get a new code.' },
        { status: 429 },
      );
    }
    if (!emailCodeMatches(String(userId), row.pending_email, code, row.pending_email_code_hash)) {
      await sql`
        UPDATE public.users
        SET pending_email_attempts = pending_email_attempts + 1
        WHERE id = ${userId}
      `;
      return NextResponse.json(
        { success: false, message: 'That code is not correct. Please check and try again.' },
        { status: 400 },
      );
    }

    // Re-check uniqueness: another user may have taken the email since.
    const clash = await sql`
      SELECT id FROM public.users
      WHERE LOWER(email) = LOWER(${row.pending_email}) AND id <> ${userId}
      LIMIT 1
    `;
    if (clash.length > 0) {
      return NextResponse.json(
        { success: false, message: 'This email is already used by another user.' },
        { status: 409 },
      );
    }

    await sql`
      UPDATE public.users
      SET email = ${row.pending_email},
          pending_email = NULL,
          pending_email_code_hash = NULL,
          pending_email_expires_at = NULL,
          pending_email_attempts = 0,
          pending_email_sent_at = NULL,
          session_version = session_version + 1
      WHERE id = ${userId}
    `;
    invalidateSessionCache(String(userId));

    return NextResponse.json({
      success: true,
      message: 'Email verified and updated. Please sign in again with your new email.',
      reauthRequired: true,
    });
  } catch (error: any) {
    console.error('API Verify Email Error:', error);
    return NextResponse.json(
      { success: false, message: 'Failed to verify email.' },
      { status: 500 },
    );
  }
}
