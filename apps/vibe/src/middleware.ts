import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { authConfig } from "@/auth.config";
import { isSignOutClearingPath } from "@/lib/auth-cookies";
import { unauthenticatedLoginUrl } from "@/lib/auth-redirect";
import { isPublicMetadataPath } from "@/lib/public-metadata";

const { auth } = NextAuth(authConfig);

function isPublicPath(pathname: string): boolean {
  if (pathname === "/api/health") return true;
  if (pathname.startsWith("/login")) return true;
  if (pathname.startsWith("/api/auth")) return true;
  if (pathname.startsWith("/api/ingest/")) return true;
  if (pathname === "/api/github/callback") return true;
  if (pathname === "/api/cron/sync") return true;
  if (pathname.startsWith("/fonts/")) return true;
  if (isPublicMetadataPath(pathname)) return true;
  return false;
}

/**
 * Members-only vibe log. Guests hit the sign-in wall.
 */
const withAuth = auth((req) => {
  const { pathname, search } = req.nextUrl;
  const bypass = process.env.AUTH_DEV_BYPASS === "1";

  if (pathname.startsWith("/api/")) {
    return NextResponse.next();
  }

  if (bypass || isPublicPath(pathname)) {
    return NextResponse.next();
  }

  if (!req.auth) {
    const target = unauthenticatedLoginUrl({
      origin: req.nextUrl.origin,
      host: req.headers.get("host"),
      pathname,
      search,
    });
    return NextResponse.redirect(target, 307);
  }

  return NextResponse.next();
});

export default function middleware(request: NextRequest) {
  if (isSignOutClearingPath(request.nextUrl.pathname)) {
    return NextResponse.next();
  }
  return withAuth(request, { params: Promise.resolve({}) });
}

export const config = {
  matcher: [
    "/((?!api/health|_next/static|_next/image|favicon.ico|icon(?:/|$)|apple-icon|opengraph-image|twitter-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|woff2)$).*)",
  ],
};
