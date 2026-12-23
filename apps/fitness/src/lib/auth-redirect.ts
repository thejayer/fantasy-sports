/**
 * Where to send a signed-out visitor. Product hosts bounce to the apex
 * login; localhost / Vercel previews keep a same-origin /login so e2e and
 * local OAuth still work.
 *
 * Copied to apps/web, apps/fitness and apps/vibe; packages/sj-ui/check.sh
 * fails if the copies drift.
 */

import {
  APEX_HOST,
  hostnameFromHostHeader,
  isLoopbackHost,
  isSharedSessionHost,
  isVercelPreviewHost,
} from "@/lib/auth-cookies";
import { safeCallbackUrl } from "@/lib/safe-redirect";

export const APEX_ORIGIN = "https://strictlyjayers.com";
export const APEX_LOGIN_PATH = "/login";

export function apexOriginFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const raw = (
    env.COMMUNITY_SITE_URL?.trim() ||
    env.SITE_URL?.trim() ||
    APEX_ORIGIN
  ).replace(/\/+$/, "");
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return APEX_ORIGIN;
    return url.origin;
  } catch {
    return APEX_ORIGIN;
  }
}

export function shouldRedirectToApexLogin(
  hostHeader: string | null | undefined,
  apexOrigin: string = apexOriginFromEnv(),
): boolean {
  const hostname = hostnameFromHostHeader(hostHeader);
  if (!hostname) return false;
  if (isLoopbackHost(hostname) || isVercelPreviewHost(hostname)) return false;
  if (!isSharedSessionHost(hostname)) return false;
  let apexHost = APEX_HOST;
  try {
    apexHost = new URL(apexOrigin).hostname.toLowerCase();
  } catch {
    apexHost = APEX_HOST;
  }
  if (hostname === apexHost || hostname === `www.${apexHost}`) return false;
  return true;
}

export function absoluteRequestUrl(
  origin: string,
  pathname: string,
  search = "",
): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${origin.replace(/\/+$/, "")}${path}${search}`;
}

/**
 * Login URL for an unauthenticated page request.
 * Production product hosts → https://strictlyjayers.com/login?callbackUrl=<encoded absolute URL>
 * Apex / localhost → /login?callbackUrl=<safe relative or absolute>
 */
export function unauthenticatedLoginUrl(input: {
  origin: string;
  host: string | null | undefined;
  pathname: string;
  search?: string;
  apexOrigin?: string;
}): URL {
  const search = input.search ?? "";
  const apexOrigin = input.apexOrigin ?? apexOriginFromEnv();
  const useApex = shouldRedirectToApexLogin(input.host, apexOrigin);
  const callbackRaw = useApex
    ? absoluteRequestUrl(input.origin, input.pathname, search)
    : `${input.pathname}${search}`;
  const callback = safeCallbackUrl(callbackRaw);
  const loginOrigin = useApex ? apexOrigin : input.origin;
  const url = new URL(APEX_LOGIN_PATH, loginOrigin);
  url.searchParams.set("callbackUrl", callback);
  return url;
}
