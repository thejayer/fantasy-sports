import { isSameOriginRequest } from "@/lib/signout-chain";
import {
  ACCESS_REQUEST_CONFIRMATION,
  ACCESS_REQUEST_UNAVAILABLE,
  HONEYPOT_FIELD,
  isHoneypotFilled,
  parseAccessRequestJson,
  validateAccessRequestFields,
} from "@/lib/access-request";
import {
  clientIpKey,
  defaultAccessRequestRateStores,
  takeAccessRequestSlots,
  type RateLimitStore,
} from "@/lib/access-request-rate-limit";
import {
  createSendAccessRequestMail,
  readSmtpConfig,
  type SendAccessRequestMail,
} from "@/lib/access-request-smtp";

const NO_STORE = { "cache-control": "no-store" } as const;

export type AccessRequestDeps = {
  siteUrl?: string;
  now?: number;
  env?: NodeJS.Dict<string>;
  sendMail?: SendAccessRequestMail;
  ipStore?: RateLimitStore;
  emailStore?: RateLimitStore;
  instanceStore?: RateLimitStore;
};

function json(
  status: number,
  body: unknown,
  extra?: HeadersInit,
): Response {
  return Response.json(body, {
    status,
    headers: { ...NO_STORE, ...extra },
  });
}

function accepted(): Response {
  return json(202, {
    ok: true,
    message: ACCESS_REQUEST_CONFIRMATION,
  });
}

function logStatus(code: string): void {
  console.info(`access-request ${code}`);
}

export function methodNotAllowedResponse(): Response {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { ...NO_STORE, allow: "POST" },
  });
}

export async function handleAccessRequest(
  request: Request,
  deps: AccessRequestDeps = {},
): Promise<Response> {
  const env = deps.env ?? process.env;
  const siteUrl = deps.siteUrl ?? env.SITE_URL?.trim() ?? "";
  if (!isSameOriginRequest(request, siteUrl)) {
    return new Response("Forbidden", { status: 403, headers: NO_STORE });
  }

  const parsed = await parseAccessRequestJson(request);
  if (!parsed.ok) {
    return json(parsed.status, { ok: false, error: "invalid" });
  }

  const honeypot = isHoneypotFilled(parsed.value[HONEYPOT_FIELD]);
  const validated = validateAccessRequestFields(parsed.value);
  if (!honeypot && !validated.ok) {
    return json(400, { ok: false, error: "invalid", fields: validated.fields });
  }

  const stores = defaultAccessRequestRateStores();
  const ipStore = deps.ipStore ?? stores.ip;
  const emailStore = deps.emailStore ?? stores.email;
  const instanceStore = deps.instanceStore ?? stores.instance;

  if (honeypot) {
    const ipOnly = ipStore.take(clientIpKey(request), deps.now);
    if (!ipOnly.ok) {
      logStatus("rate-limited");
      return json(
        429,
        { ok: false, error: "rate_limited" },
        { "retry-after": String(ipOnly.retryAfterSec) },
      );
    }
    const smtp = readSmtpConfig(env);
    if (!smtp.ok) {
      logStatus("unconfigured");
      return json(503, {
        ok: false,
        error: "unavailable",
        message: ACCESS_REQUEST_UNAVAILABLE,
      });
    }
    logStatus("dropped");
    return accepted();
  }

  const limited = takeAccessRequestSlots({
    ipKey: clientIpKey(request),
    emailKey: validated.ok
      ? `email:${validated.value.email}`
      : "email:dropped",
    now: deps.now,
    ipStore,
    emailStore,
    instanceStore,
  });
  if (!limited.ok) {
    logStatus("rate-limited");
    return json(
      429,
      { ok: false, error: "rate_limited" },
      { "retry-after": String(limited.retryAfterSec) },
    );
  }

  const smtp = readSmtpConfig(env);
  if (!smtp.ok) {
    logStatus("unconfigured");
    return json(503, {
      ok: false,
      error: "unavailable",
      message: ACCESS_REQUEST_UNAVAILABLE,
    });
  }
  if (!validated.ok) {
    return json(400, { ok: false, error: "invalid", fields: validated.fields });
  }

  const send = deps.sendMail ?? createSendAccessRequestMail(smtp.config);
  try {
    await send(validated.value);
  } catch {
    logStatus("smtp-failed");
    return json(503, {
      ok: false,
      error: "unavailable",
      message: ACCESS_REQUEST_UNAVAILABLE,
    });
  }

  logStatus("sent");
  return accepted();
}
