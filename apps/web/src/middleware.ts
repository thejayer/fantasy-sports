import NextAuth from "next-auth";
import { NextResponse } from "next/server";

import { authConfig } from "@/auth.config";
import { unauthenticatedLoginUrl } from "@/lib/auth-redirect";
import { isPublicMetadataPath } from "@/lib/public-metadata";

const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const { pathname, search } = req.nextUrl;
  const isLogin = pathname.startsWith("/login");
  const isAuthApi = pathname.startsWith("/api/auth");
  const isHealth = pathname === "/api/health";
  const isRevalidate = pathname === "/api/revalidate";
  const bypass = process.env.AUTH_DEV_BYPASS === "1";

  if (
    bypass ||
    isLogin ||
    isAuthApi ||
    isHealth ||
    isRevalidate ||
    isPublicMetadataPath(pathname)
  ) {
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

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|icon(?:/|$)|apple-icon|opengraph-image|twitter-image|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
