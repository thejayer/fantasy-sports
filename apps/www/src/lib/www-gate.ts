/**
 * What an unauthenticated visitor may hit on the apex. Everything else
 * redirects to /login. Token-protected routes (revalidate / ingest / cron)
 * live on the other apps; listed here so a copy-paste of this gate stays
 * honest if they are added.
 *
 * POST /api/access-request is the login-card form (no session). Other methods
 * on that path are 405 in middleware, not a login redirect.
 */

import { isCasinoConfigured, isCasinoPath } from "@/lib/casino";
import { isPublicMetadataPath } from "@/lib/public-metadata";

/** Middleware-only. Always strip inbound copies before setting. */
export const AUTH_SURFACE_HEADER = "x-sj-auth-surface";
/** Middleware-set pathname. Never trust a client copy. */
export const PATHNAME_HEADER = "x-sj-pathname";

export function isAuthSurfacePath(pathname: string): boolean {
  if (pathname === "/login" || pathname.startsWith("/login/")) return true;
  if (pathname === "/signed-out" || pathname.startsWith("/signed-out/")) {
    return true;
  }
  return false;
}

/**
 * Copy request headers for `NextResponse.next`, dropping any client-supplied
 * auth-surface / pathname flags, then set them from the real request path.
 */
export function applyAuthSurfaceHeader(
  incoming: Headers,
  pathname: string,
): Headers {
  const headers = new Headers(incoming);
  headers.delete(AUTH_SURFACE_HEADER);
  headers.delete(PATHNAME_HEADER);
  headers.set(PATHNAME_HEADER, pathname);
  if (isAuthSurfacePath(pathname)) {
    headers.set(AUTH_SURFACE_HEADER, "1");
  }
  return headers;
}

export function isTokenProtectedPath(pathname: string): boolean {
  if (pathname === "/api/revalidate") return true;
  if (pathname.startsWith("/api/ingest/")) return true;
  if (pathname === "/api/github/callback") return true;
  if (pathname === "/api/cron/sync") return true;
  return false;
}

export function isAccessRequestPath(pathname: string): boolean {
  return pathname === "/api/access-request";
}

export function isPublicUnauthenticatedPath(
  pathname: string,
  method?: string,
): boolean {
  if (isAccessRequestPath(pathname)) {
    return method?.toUpperCase() === "POST";
  }
  if (isAuthSurfacePath(pathname)) return true;
  if (pathname === "/api/health") return true;
  if (pathname.startsWith("/api/auth")) return true;
  if (pathname === "/api/me") return true;
  if (pathname === "/api/signout-all") return true;
  if (isTokenProtectedPath(pathname)) return true;
  if (pathname === "/robots.txt" || pathname === "/sitemap.xml") return true;
  if (pathname.startsWith("/fonts/")) return true;
  if (pathname === "/jayer-technologies-logo.png") return true;
  if (pathname.startsWith("/_next/static") || pathname.startsWith("/_next/image")) {
    return true;
  }
  if (isPublicMetadataPath(pathname)) return true;
  return false;
}

/** /casino is public-unauthenticated only when the proxy is off (the handler 404s). */
export function isCasinoPassthroughPath(pathname: string): boolean {
  return isCasinoPath(pathname) && !isCasinoConfigured();
}
