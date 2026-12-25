import { afterEach, describe, expect, it, vi } from "vitest";

import {
  ACCESS_REQUEST_CONFIRMATION,
  ACCESS_REQUEST_UNAVAILABLE,
} from "@/lib/access-request";
import { createSlidingWindowLimiter } from "@/lib/access-request-rate-limit";
import { handleAccessRequest } from "@/lib/access-request-handler";
import type { SendAccessRequestMail } from "@/lib/access-request-smtp";

import { GET, POST } from "./route";

const SITE = "https://www.example.test";
const VALID_ENV = {
  SITE_URL: SITE,
  SJ_ACCESS_REQUEST_TO: "ops@example.com",
  SJ_SMTP_HOST: "smtp.agentmail.to",
  SJ_SMTP_PORT: "465",
  SJ_SMTP_USER: "smtp-user",
  SJ_SMTP_PASS: "smtp-pass",
  SJ_SMTP_FROM: "alerts@example.com",
};

const FIELDS = {
  name: "Ada",
  email: "ada@sj.com",
  note: "I play in the group chat.",
};

function mockSend() {
  return vi.fn(async () => undefined);
}

function post(
  headers: Record<string, string>,
  body: unknown,
  init?: { env?: NodeJS.Dict<string>; sendMail?: ReturnType<typeof mockSend> },
) {
  const extraHeaders = { "content-type": "application/json", ...headers };
  const request = new Request(`${SITE}/api/access-request`, {
    method: "POST",
    headers: extraHeaders,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return handleAccessRequest(request, {
    env: init?.env ?? VALID_ENV,
    sendMail: (init?.sendMail ?? mockSend()) as SendAccessRequestMail,
    ipStore: createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 20,
      maxKeys: 32,
    }),
    emailStore: createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 20,
      maxKeys: 32,
    }),
    instanceStore: createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 20,
      maxKeys: 1,
    }),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/access-request", () => {
  it("refuses a cross-origin request", async () => {
    const sendMail = mockSend();
    const res = await post({ origin: "https://evil.test" }, FIELDS, {
      sendMail,
    });
    expect(res.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("returns 405 on GET", async () => {
    const res = GET();
    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it("rejects missing, invalid, oversize, and header-injection fields", async () => {
    const sendMail = mockSend();
    expect((await post({ origin: SITE }, {}, { sendMail })).status).toBe(400);
    expect(
      (await post({ origin: SITE }, { ...FIELDS, email: "nope" }, { sendMail }))
        .status,
    ).toBe(400);
    expect(
      (
        await post(
          { origin: SITE },
          { ...FIELDS, note: "n".repeat(501) },
          { sendMail },
        )
      ).status,
    ).toBe(400);
    const injected = await post(
      { origin: SITE },
      { ...FIELDS, name: "Ada\r\nBcc: evil@example.com" },
      { sendMail },
    );
    expect(injected.status).toBe(400);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("returns 503 for a honeypot when SMTP is unconfigured", async () => {
    const sendMail = mockSend();
    const env: NodeJS.Dict<string> = { ...VALID_ENV };
    delete env.SJ_SMTP_PASS;
    const res = await post(
      { origin: SITE },
      { ...FIELDS, website: "https://spam.example" },
      { env, sendMail },
    );
    expect(res.status).toBe(503);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("silently confirms a filled honeypot without calling SMTP", async () => {
    const sendMail = mockSend();
    const res = await post(
      { origin: SITE },
      { ...FIELDS, website: "https://spam.example" },
      { sendMail },
    );
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.message).toBe(ACCESS_REQUEST_CONFIRMATION);
    expect(JSON.stringify(body).toLowerCase()).not.toMatch(
      /allowlist|honeypot|bot/,
    );
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("does not exhaust instance quota when bots submit filled honeypots", async () => {
    const sendMail = mockSend();
    const ipStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 8,
      maxKeys: 16,
    });
    const emailStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 3,
      maxKeys: 16,
    });
    const instanceStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      maxKeys: 1,
    });
    for (let i = 0; i < 3; i += 1) {
      const botRes = await handleAccessRequest(
        new Request(`${SITE}/api/access-request`, {
          method: "POST",
          headers: {
            origin: SITE,
            "content-type": "application/json",
            "x-forwarded-for": `198.51.100.${i + 1}`,
          },
          body: JSON.stringify({ ...FIELDS, website: "https://spam.example" }),
        }),
        {
          env: VALID_ENV,
          sendMail: sendMail as SendAccessRequestMail,
          ipStore,
          emailStore,
          instanceStore,
        },
      );
      expect(botRes.status).toBe(202);
    }
    const legitRes = await handleAccessRequest(
      new Request(`${SITE}/api/access-request`, {
        method: "POST",
        headers: {
          origin: SITE,
          "content-type": "application/json",
          "x-forwarded-for": "198.51.100.99",
        },
        body: JSON.stringify(FIELDS),
      }),
      {
        env: VALID_ENV,
        sendMail: sendMail as SendAccessRequestMail,
        ipStore,
        emailStore,
        instanceStore,
      },
    );
    expect(legitRes.status).toBe(202);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("rate-limits with Retry-After", async () => {
    const sendMail = mockSend();
    const ipStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      maxKeys: 8,
    });
    const emailStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      maxKeys: 8,
    });
    const instanceStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 20,
      maxKeys: 1,
    });
    const requestFor = (email: string) =>
      new Request(`${SITE}/api/access-request`, {
        method: "POST",
        headers: { origin: SITE, "content-type": "application/json" },
        body: JSON.stringify({ ...FIELDS, email }),
      });
    const first = await handleAccessRequest(requestFor("ada@sj.com"), {
      env: VALID_ENV,
      sendMail: sendMail as SendAccessRequestMail,
      ipStore,
      emailStore,
      instanceStore,
    });
    expect(first.status).toBe(202);
    const second = await handleAccessRequest(requestFor("ada@sj.com"), {
      env: VALID_ENV,
      sendMail: sendMail as SendAccessRequestMail,
      ipStore,
      emailStore,
      instanceStore,
    });
    expect(second.status).toBe(429);
    expect(Number(second.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("shares the IP bucket across spoofed leftmost X-Forwarded-For hops", async () => {
    const sendMail = mockSend();
    const ipStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      maxKeys: 8,
    });
    const emailStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 8,
      maxKeys: 8,
    });
    const instanceStore = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 20,
      maxKeys: 1,
    });
    const requestFor = (xff: string, email: string) =>
      new Request(`${SITE}/api/access-request`, {
        method: "POST",
        headers: {
          origin: SITE,
          "content-type": "application/json",
          "x-forwarded-for": xff,
        },
        body: JSON.stringify({ ...FIELDS, email }),
      });
    const deps = {
      env: VALID_ENV,
      sendMail: sendMail as SendAccessRequestMail,
      ipStore,
      emailStore,
      instanceStore,
    };
    const first = await handleAccessRequest(
      requestFor("203.0.113.9, 198.51.100.7", "ada@sj.com"),
      deps,
    );
    expect(first.status).toBe(202);
    const spoofed = await handleAccessRequest(
      requestFor("192.0.2.1, 198.51.100.7", "bob@sj.com"),
      deps,
    );
    expect(spoofed.status).toBe(429);
    expect(sendMail).toHaveBeenCalledOnce();
  });

  it("fail-closes with 503 when any required SJ_* env var is missing", async () => {
    const sendMail = mockSend();
    const env: NodeJS.Dict<string> = { ...VALID_ENV };
    delete env.SJ_SMTP_PASS;
    const res = await post({ origin: SITE }, FIELDS, { env, sendMail });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.message).toBe(ACCESS_REQUEST_UNAVAILABLE);
    expect(JSON.stringify(body)).not.toMatch(/SJ_SMTP|smtp-pass|PASSWORD/i);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sends through mocked SMTP and returns generic confirmation", async () => {
    const sendMail = mockSend();
    const res = await post({ origin: SITE }, FIELDS, { sendMail });
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body.message).toBe(ACCESS_REQUEST_CONFIRMATION);
    expect(JSON.stringify(body).toLowerCase()).not.toMatch(
      /allowlist|already a member/,
    );
    expect(sendMail).toHaveBeenCalledWith(FIELDS);
  });
});

describe("route POST wrapper", () => {
  it("is the exported POST handler", async () => {
    const res = await POST(
      new Request(`${SITE}/api/access-request`, {
        method: "POST",
        headers: { origin: "https://evil.test", "content-type": "application/json" },
        body: JSON.stringify(FIELDS),
      }),
    );
    expect(res.status).toBe(403);
  });
});
