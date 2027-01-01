import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { sql } from "@/lib/db";

const loginAttempts = new Map<string, { count: number; lockedUntil: number }>();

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
          const users = await sql`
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
          };
        } catch (error) {
          console.error("Auth error:", error);
          return null;
        }
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user, trigger, session }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.name = user.name;
      }
      // Profile edit: reflect saved name/email in the session immediately.
      if (trigger === "update" && session) {
        if (typeof session.name === "string" && session.name.trim()) {
          token.name = session.name.trim();
        }
        if (typeof session.email === "string" && session.email.trim()) {
          token.email = session.email.trim();
        }
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.role = token.role as string;
        session.user.name = token.name as string;
      }
      return session;
    },
  },

  secret: process.env.NEXTAUTH_SECRET,
};
