/**
 * In-memory sliding-window throttle for POST /api/access-request.
 *
 * Cloud Run (and Vercel) scale to many instances, each with its own map, so
 * this is a lightweight app-layer brake — not a global quota. Bound the map
 * so a flood of unique keys cannot grow memory without limit.
 */

export type RateLimitResult =
  | { ok: true }
  | { ok: false; retryAfterSec: number };

export type RateLimitStore = {
  take: (key: string, now?: number) => RateLimitResult;
  size: () => number;
};

export type RateLimitOptions = {
  windowMs: number;
  maxHits: number;
  maxKeys: number;
};

export const ACCESS_REQUEST_IP_LIMIT: RateLimitOptions = {
  windowMs: 10 * 60 * 1000,
  maxHits: 8,
  maxKeys: 2048,
};

export const ACCESS_REQUEST_EMAIL_LIMIT: RateLimitOptions = {
  windowMs: 10 * 60 * 1000,
  maxHits: 3,
  maxKeys: 2048,
};

/** Caps SMTP sends on this process even if IP/email keys are rotated. */
export const ACCESS_REQUEST_INSTANCE_LIMIT: RateLimitOptions = {
  windowMs: 10 * 60 * 1000,
  maxHits: 20,
  maxKeys: 1,
};

export const INSTANCE_RATE_KEY = "instance";

export function createSlidingWindowLimiter(
  options: RateLimitOptions,
): RateLimitStore {
  const { windowMs, maxHits, maxKeys } = options;
  const hits = new Map<string, number[]>();

  function prune(timestamps: number[], now: number): number[] {
    const cutoff = now - windowMs;
    return timestamps.filter((t) => t > cutoff);
  }

  function touch(key: string, timestamps: number[]): void {
    if (hits.has(key)) hits.delete(key);
    hits.set(key, timestamps);
  }

  function dropExpired(now: number): void {
    for (const [existing, timestamps] of hits) {
      const kept = prune(timestamps, now);
      if (kept.length === 0) hits.delete(existing);
      else hits.set(existing, kept);
    }
  }

  function canAdmit(key: string, now: number): boolean {
    if (hits.has(key) || hits.size < maxKeys) return true;
    dropExpired(now);
    return hits.has(key) || hits.size < maxKeys;
  }

  return {
    take(key: string, now = Date.now()): RateLimitResult {
      const pruned = prune(hits.get(key) ?? [], now);
      if (pruned.length >= maxHits) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((pruned[0]! + windowMs - now) / 1000),
        );
        touch(key, pruned);
        return { ok: false, retryAfterSec };
      }
      if (!canAdmit(key, now)) {
        return { ok: false, retryAfterSec: Math.max(1, Math.ceil(windowMs / 1000)) };
      }
      pruned.push(now);
      touch(key, pruned);
      return { ok: true };
    },
    size() {
      return hits.size;
    },
  };
}

const defaultIpStore = createSlidingWindowLimiter(ACCESS_REQUEST_IP_LIMIT);
const defaultEmailStore = createSlidingWindowLimiter(ACCESS_REQUEST_EMAIL_LIMIT);
const defaultInstanceStore = createSlidingWindowLimiter(
  ACCESS_REQUEST_INSTANCE_LIMIT,
);

export function defaultAccessRequestRateStores(): {
  ip: RateLimitStore;
  email: RateLimitStore;
  instance: RateLimitStore;
} {
  return {
    ip: defaultIpStore,
    email: defaultEmailStore,
    instance: defaultInstanceStore,
  };
}

/**
 * Cloud Run / GCLB append the connecting address on the **right** of
 * X-Forwarded-For. The leftmost hop (and X-Real-IP) are client-controlled, so
 * they are not used as throttle keys. Missing XFF shares `ip:unknown`.
 */
export function clientIpKey(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = forwarded
      .split(",")
      .map((hop) => hop.trim())
      .filter(Boolean);
    const last = hops[hops.length - 1];
    if (last) return `ip:${last.slice(0, 64)}`;
  }
  return "ip:unknown";
}

export function takeAccessRequestSlots(args: {
  ipKey: string;
  emailKey: string;
  now?: number;
  ipStore?: RateLimitStore;
  emailStore?: RateLimitStore;
  instanceStore?: RateLimitStore;
}): RateLimitResult {
  const now = args.now ?? Date.now();
  const ipStore = args.ipStore ?? defaultIpStore;
  const emailStore = args.emailStore ?? defaultEmailStore;
  const instanceStore = args.instanceStore ?? defaultInstanceStore;
  const ip = ipStore.take(args.ipKey, now);
  if (!ip.ok) {
    return { ok: false, retryAfterSec: Math.max(1, ip.retryAfterSec) };
  }
  const email = emailStore.take(args.emailKey, now);
  if (!email.ok) {
    return { ok: false, retryAfterSec: Math.max(1, email.retryAfterSec) };
  }
  const instance = instanceStore.take(INSTANCE_RATE_KEY, now);
  if (instance.ok) return { ok: true };
  return { ok: false, retryAfterSec: Math.max(1, instance.retryAfterSec) };
}
