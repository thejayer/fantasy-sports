import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { authConfig } from "@/auth.config";
import {
  apexRedirectUrl,
  shouldRedirectWwwToApex,
} from "@/lib/apex-host";
import { isSignOutClearingPath } from "@/lib/auth-cookies";
import { unauthenticatedLoginUrl } from "@/lib/auth-redirect";
import { isCasinoPath } from "@/lib/casino";
import { casinoSignedOutResponse } from "@/lib/casino-gate";
import {
  applyAuthSurfaceHeader,
  isAccessRequestPath,
  isCasinoPassthroughPath,
  isPublicUnauthenticatedPath,
} from "@/lib/www-gate";

const { auth } = NextAuth(authConfig);

function apexRedirect(request: NextRequest): NextResponse | null {
  const siteUrl = process.env.SITE_URL?.trim() || "";
  const host = request.headers.get("host");
  if (siteUrl && shouldRedirectWwwToApex(host, siteUrl)) {
    const target = apexRedirectUrl(
      siteUrl,
      request.nextUrl.pathname,
      request.nextUrl.search,
    );
    return NextResponse.redirect(target, 308);
  }
  return null;
}

function loginRedirect(request: NextRequest): NextResponse {
  const target = unauthenticatedLoginUrl({
    origin: request.nextUrl.origin,
    host: request.headers.get("host"),
    pathname: request.nextUrl.pathname,
    search: request.nextUrl.search,
  });
  return NextResponse.redirect(target, 307);
}

function withAuthSurfaceHeader(request: NextRequest): Headers {
  return applyAuthSurfaceHeader(request.headers, request.nextUrl.pathname);
}

/**
 * Full-site allowlist. Public: login, signed-out, health, Auth.js, /api/me,
 * POST /api/access-request, metadata chrome. Other methods on
 * /api/access-request are 405. /casino/** is gated when CASINO_URL is set
 * (pages → sign-in, assets → 401). The matcher covers image-extension
 * paths too — `/nope.png` must hit this gate. A second matcher entry still
 * pulls every /casino/** path in; the Route Handler re-checks.
 */
const withSiteAuth = auth((request) => {
  const headers = withAuthSurfaceHeader(request);
  if (
    isAccessRequestPath(request.nextUrl.pathname) &&
    request.method !== "POST"
  ) {
    return new NextResponse("Method Not Allowed", {
      status: 405,
      headers: { allow: "POST", "cache-control": "no-store" },
    });
  }
  if (process.env.AUTH_DEV_BYPASS === "1") {
    return NextResponse.next({ request: { headers } });
  }
  if (isPublicUnauthenticatedPath(request.nextUrl.pathname, request.method)) {
    return NextResponse.next({ request: { headers } });
  }
  if (isCasinoPassthroughPath(request.nextUrl.pathname)) {
    return NextResponse.next({ request: { headers } });
  }
  if (!request.auth) {
    if (isCasinoPath(request.nextUrl.pathname)) {
      return casinoSignedOutResponse(request, { absolute: true });
    }
    return loginRedirect(request);
  }
  return NextResponse.next({ request: { headers } });
});

export default function middleware(request: NextRequest) {
  const redirected = apexRedirect(request);
  if (redirected) return redirected;
  // Auth.js `auth()` writes csrf / callback-url cookies on every request.
  // That merge uses ResponseCookies and would clobber sign-out deletions.
  if (isSignOutClearingPath(request.nextUrl.pathname)) {
    return NextResponse.next();
  }
  // next-auth types this wrapper as an App Route handler (req + ctx).
  return withSiteAuth(request, { params: Promise.resolve({}) });
}

export const config = {
  matcher: [
    // Generic icon/font assets stay public via www-gate, not by skipping
    // middleware — image-extension 404s must still 307 to /login.
    "/((?!_next/static|_next/image).*)",
    "/casino/:path*",
  ],
};
