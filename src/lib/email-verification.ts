import { createHash, randomInt, timingSafeEqual } from 'crypto';

/**
 * Email-change verification codes.
 *
 * The repo has no mailer dependency, so codes are sent through the
 * Resend HTTP API when RESEND_API_KEY + EMAIL_FROM are configured on
 * the server (Vercel Environment Variables). When they are not set the
 * flow fails closed: the login email is NOT changed and the profile
 * API tells the user verification email is not configured yet. The
 * code itself is never returned to the browser or logged.
 */

export const EMAIL_CODE_TTL_MS = 15 * 60 * 1000;
export const EMAIL_CODE_MAX_ATTEMPTS = 5;
export const EMAIL_CODE_RESEND_MS = 60 * 1000;

export function isVerificationEmailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export function generateEmailCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0');
}

/** Only the hash is stored; bound to the user + pending email. */
export function hashEmailCode(userId: string, pendingEmail: string, code: string): string {
  const pepper = process.env.NEXTAUTH_SECRET || '';
  return createHash('sha256')
    .update(`${userId}:${pendingEmail.trim().toLowerCase()}:${code}:${pepper}`)
    .digest('hex');
}

export function emailCodeMatches(
  userId: string,
  pendingEmail: string,
  code: string,
  storedHash: string | null | undefined,
): boolean {
  if (!storedHash) return false;
  const expected = Buffer.from(storedHash, 'hex');
  const actual = Buffer.from(hashEmailCode(userId, pendingEmail, code), 'hex');
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function sendVerificationEmail(to: string, code: string): Promise<boolean> {
  if (!isVerificationEmailConfigured()) return false;
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [to],
        subject: 'Your Rehanza Hub email verification code',
        text:
          `Your verification code is ${code}. It expires in 15 minutes.\n\n` +
          'Enter it on your Rehanza Hub profile page to confirm this as your new login email. ' +
          'If you did not request this change, ignore this email — your login email stays unchanged.',
      }),
    });
    if (!res.ok) {
      console.error('Verification email send failed:', res.status);
      return false;
    }
    return true;
  } catch (error) {
    console.error('Verification email send failed:', (error as Error)?.message || 'unknown');
    return false;
  }
}
