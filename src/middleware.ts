import { getToken } from "next-auth/jwt";
import { NextResponse, type NextRequest } from "next/server";
import { neon } from "@neondatabase/serverless";

const PUBLIC_API_PREFIXES = [
  "/api/auth",
  "/api/widgets", // Bearer-token protected in the route itself.
  "/api/order-alerts/woocommerce", // Webhook-secret protected in the route itself.
];

/**
 * Old-session invalidation at the edge: many API routes rely on this
 * middleware alone, so decoding the JWT is not enough — its
 * session_version (token.sv, set at sign-in) must still match
 * users.session_version. Password / verified-email changes bump the
 * version, after which old JWTs are rejected here as well as in the
 * NextAuth jwt callback (src/lib/auth.ts).
 *
 * The version is cached per user for 15s so this is not a DB query on
 * every request. On any DB error (including the column not existing
 * yet) the request is allowed through — availability first, and the
 * jwt callback still enforces invalidation for session-checked routes.
 */
const versionCache = new Map<string, { version: number | null; at: number }>();
const VERSION_CACHE_MS = 15_000;
let sqlClient: ReturnType<typeof neon> | null = null;

async function currentSessionVersion(userId: string): Promise<number | null> {
  const cached = versionCache.get(userId);
  if (cached && Date.now() - cached.at < VERSION_CACHE_MS) return cached.version;
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return null;
  if (!sqlClient) sqlClient = neon(dbUrl);
  const rows = (await sqlClient`
    SELECT session_version FROM public.users WHERE id = ${userId} LIMIT 1
  `) as { session_version: number }[];
  // -1 = user row no longer exists: reject. DB errors throw and fail open below.
  const version = rows[0] ? Number(rows[0].session_version ?? 1) || 1 : -1;
  versionCache.set(userId, { version, at: Date.now() });
  return version;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_API_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
    return NextResponse.next();
  }

  const token = await getToken({
    req: request,
    secret: process.env.NEXTAUTH_SECRET,
  });

  if (token) {
    const userId = typeof token.id === "string" ? token.id : null;
    if (userId) {
      try {
        const version = await currentSessionVersion(userId);
        // version === null only when DATABASE_URL is unset; -1 means
        // the user row is gone. Reject on either confirmed state.
        if (version !== null && (Number(token.sv ?? 1) || 1) !== version) {
          if (pathname.startsWith("/api/")) {
            return NextResponse.json({ error: "Session expired. Please sign in again." }, { status: 401 });
          }
          const loginUrl = new URL("/login", request.url);
          loginUrl.searchParams.set("callbackUrl", `${pathname}${request.nextUrl.search}`);
          return NextResponse.redirect(loginUrl);
        }
      } catch {
        // DB unreachable / column pending: allow; jwt callback enforces.
      }
    }
    return NextResponse.next();
  }

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const loginUrl = new URL("/login", request.url);
  loginUrl.searchParams.set("callbackUrl", `${pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: [
    "/((?!login|_next/static|_next/image|favicon.ico|manifest.json|order-sw.js|order-received.mp3|apple-touch-icon.png|icon-512.png|images/).*)",
  ],
};
