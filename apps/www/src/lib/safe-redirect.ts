/**
 * Validation for user-supplied post-login redirect targets.
 *
 * Relative same-origin paths stay relative. Absolute URLs are allowed only
 * for the four Strictly Jayers hosts (https in production). Rejects open
 * redirects: userinfo `@`, backslashes, protocol-relative URLs, suffix
 * spoofing, and non-HTTPS off localhost.
 */

import {
  ALLOWED_CALLBACK_HOSTS,
  isLoopbackHost,
  isSharedSessionHost,
  sessionCookieDomainFromAuthUrl,
} from "@/lib/auth-cookies";

export { isSharedSessionHost };

export const DEFAULT_CALLBACK_URL = "/";

const PROBE_ORIGIN = "http://redirect-probe.invalid";
const BROWSER_STRIPPED = /[\t\r\n]/g;
const DISALLOWED = /[\s\u0000-\u001f\u007f]/;
const ALLOWED_HOSTS = new Set(ALLOWED_CALLBACK_HOSTS);

function productionSjProcess(): boolean {
  return Boolean(sessionCookieDomainFromAuthUrl());
}

function allowHttpLocal(url: URL): boolean {
  if (!isLoopbackHost(url.hostname)) return false;
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  // A production SJ host must never bounce a member to localhost.
  return !productionSjProcess();
}

function isDefaultPortForScheme(url: URL): boolean {
  if (url.port === "") return true;
  if (url.protocol === "https:" && url.port === "443") return true;
  if (url.protocol === "http:" && url.port === "80") return true;
  return false;
}

function isAllowedAbsolute(url: URL): boolean {
  if (url.username || url.password) return false;
  if (url.pathname.startsWith("//")) return false;
  if (allowHttpLocal(url)) return true;
  if (url.protocol !== "https:") return false;
  if (!isDefaultPortForScheme(url)) return false;
  return ALLOWED_HOSTS.has(url.hostname.toLowerCase());
}

function relativeFromResolved(resolved: URL): string {
  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}

function staysOnProbe(resolved: URL): boolean {
  return (
    resolved.origin === PROBE_ORIGIN &&
    !resolved.username &&
    !resolved.password &&
    !resolved.pathname.startsWith("//")
  );
}

function isSafeRelativeResult(relative: string): boolean {
  if (!relative.startsWith("/") || relative.startsWith("//")) return false;
  if (relative.includes("\\")) return false;
  return true;
}

/**
 * Reduce a caller-supplied `callbackUrl` to a safe relative path or an
 * allowlisted Strictly Jayers absolute URL.
 */
export function safeCallbackUrl(
  raw: string | null | undefined,
  fallback: string = DEFAULT_CALLBACK_URL,
): string {
  if (!raw) return fallback;

  const candidate = raw.replace(BROWSER_STRIPPED, "");
  if (!candidate || DISALLOWED.test(candidate)) return fallback;
  if (candidate.includes("\\")) return fallback;
  if (candidate.startsWith("//")) return fallback;

  if (candidate.startsWith("/")) {
    let resolved: URL;
    try {
      resolved = new URL(candidate, PROBE_ORIGIN);
    } catch {
      return fallback;
    }
    if (!staysOnProbe(resolved)) return fallback;
    const relative = relativeFromResolved(resolved);
    if (!isSafeRelativeResult(relative)) return fallback;
    let again: URL;
    try {
      again = new URL(relative, PROBE_ORIGIN);
    } catch {
      return fallback;
    }
    if (!staysOnProbe(again)) return fallback;
    if (relativeFromResolved(again) !== relative) return fallback;
    return relative;
  }

  if (!/^https?:/i.test(candidate)) return fallback;

  let absolute: URL;
  try {
    absolute = new URL(candidate);
  } catch {
    return fallback;
  }

  if (!isAllowedAbsolute(absolute)) return fallback;
  return `${absolute.origin}${absolute.pathname}${absolute.search}${absolute.hash}`;
}

export function isAllowedCallbackHost(hostname: string): boolean {
  return ALLOWED_HOSTS.has(hostname.toLowerCase());
}
