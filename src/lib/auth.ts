import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { sql } from "@/lib/db";
import { ensureUserProfileColumns } from "@/lib/user-profile";

const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();

/**
 * Old-session invalidation: every JWT carries the user's
 * session_version (token.sv) from sign-in. The jwt callback re-checks
 * it against the database; password change and verified email change
 * bump the version, so every JWT issued before that is rejected here
 * (throwing makes NextAuth return no session and clear the cookie)
 * instead of staying valid until JWT expiry.
 *
 * Tokens issued before this column existed have no sv and are treated
 * as version 1 (the column default), so deploying this does not log
 * everyone out — but the first password/email change still kills them.
 *
 * The DB row is cached per user for a few seconds so session checks do
 * not hit Neon on every API call; invalidation therefore lands within
 * ~15s on other server instances, and immediately on the instance
 * that performed the change (see invalidateSessionCache).
 */
interface SessionUserRow {
  name: string;
  email: string;
  role: string;
  sessionVersion: number;
}
const sessionUserCache = new Map<string, { row: SessionUserRow; at: number }>();
const SESSION_CACHE_MS = 15_000;

export function invalidateSessionCache(userId: string) {
  sessionUserCache.delete(String(userId));
}

async function loadSessionUser(userId: string): Promise<SessionUserRow | null> {
  const cached = sessionUserCache.get(userId);
  if (cached && Date.now() - cached.at < SESSION_CACHE_MS) return cached.row;
  const ready = await ensureUserProfileColumns();
  const rows = ready
    ? await sql`
        SELECT name, email, role, session_version
        FROM public.users WHERE id = ${userId} LIMIT 1
      `
    : await sql`
        SELECT name, email, role
        FROM public.users WHERE id = ${userId} LIMIT 1
      `;
  const row = rows[0];
  if (!row) {
    sessionUserCache.delete(userId);
    return null;
  }
  const parsed: SessionUserRow = {
    name: row.name ?? "",
    email: row.email ?? "",
    role: row.role ?? "",
    sessionVersion: Number(row.session_version ?? 1) || 1,
  };
  sessionUserCache.set(userId, { row: parsed, at: Date.now() });
  return parsed;
}

export const authOptions: NextAuthOptions = {
  session: {
    strategy: "jwt",
  },

  pages: {
    signIn: "/login",
  },

  providers: [
    CredentialsProvider({
      name: "Credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },

      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          return null;
        }
        const attemptKey = credentials.email.trim().toLowerCase();
        const attempt = loginAttempts.get(attemptKey);
        if (attempt && attempt.lockedUntil > Date.now()) return null;

        try {
          const ready = await ensureUserProfileColumns();
          const users = ready
            ? await sql`
                SELECT id, name, email, password, role, session_version
                FROM public.users
                WHERE LOWER(email) = LOWER(${credentials.email})
                LIMIT 1
              `
            : await sql`
                SELECT id, name, email, password, role
                FROM public.users
                WHERE LOWER(email) = LOWER(${credentials.email})
                LIMIT 1
              `;

          const user = users[0];

          const isValid = user
            ? await bcrypt.compare(credentials.password, user.password)
            : false;

          if (!user || !isValid) {
            const nextCount = (loginAttempts.get(attemptKey)?.count || 0) + 1;
            loginAttempts.set(attemptKey, {
              count: nextCount,
              lockedUntil: nextCount >= 5 ? Date.now() + 15 * 60 * 1000 : 0,
            });
            return null;
          }
          loginAttempts.delete(attemptKey);

          return {
            id: user.id.toString(),
            name: user.name,
            email: user.email,
            role: user.role,
            sessionVersion: Number(user.session_version ?? 1) || 1,
          };
        } catch (error) {
          console.error("Auth error:", error);
          return null;
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.name = user.name;
        token.email = user.email;
        token.sv = user.sessionVersion ?? 1;
        return token;
      }
      if (!token.id) return token;
      // Reject JWTs issued before the latest password/email change.
      // Name/email/role always come from the database, never from a
      // client-sent session update payload.
      let row: SessionUserRow | null;
      try {
        row = await loadSessionUser(String(token.id));
      } catch (error) {
        // Transient DB failure: keep the existing token rather than
        // logging everyone out; invalidation resumes on the next check.
        console.error("Session version check failed:", error);
        return token;
      }
      if (!row || (Number(token.sv ?? 1) || 1) !== row.sessionVersion) {
        throw new Error("Session invalidated. Please sign in again.");
      }
      token.name = row.name;
      token.email = row.email;
      token.role = row.role;
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.name = token.name as string;
        session.user.email = token.email as string;
      }
      return session;
    },
  },

  secret: process.env.NEXTAUTH_SECRET,
};
