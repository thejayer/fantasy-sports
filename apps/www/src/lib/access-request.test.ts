import { describe, expect, it } from "vitest";

import {
  ACCESS_REQUEST_CONFIRMATION,
  MAX_BODY_BYTES,
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  containsHeaderUnsafe,
  contentTypeIsJson,
  declaredContentLengthOverCap,
  formatAccessRequestBody,
  isHoneypotFilled,
  parseAccessRequestJson,
  stripHeaderUnsafe,
  validateAccessRequestFields,
} from "./access-request";
import {
  ACCESS_REQUEST_EMAIL_LIMIT,
  ACCESS_REQUEST_INSTANCE_LIMIT,
  clientIpKey,
  createSlidingWindowLimiter,
  takeAccessRequestSlots,
} from "./access-request-rate-limit";

describe("validateAccessRequestFields", () => {
  const valid = {
    name: "Ada",
    email: "Ada@SJ.com",
    note: "I play in the group chat.",
  };

  it("normalizes email and accepts a complete payload", () => {
    const result = validateAccessRequestFields(valid);
    expect(result).toEqual({
      ok: true,
      value: {
        name: "Ada",
        email: "ada@sj.com",
        note: "I play in the group chat.",
      },
    });
  });

  it("requires name, email, and note", () => {
    const result = validateAccessRequestFields({});
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fields.name).toBeTruthy();
    expect(result.fields.email).toBeTruthy();
    expect(result.fields.note).toBeTruthy();
  });

  it("rejects an invalid email", () => {
    const result = validateAccessRequestFields({
      ...valid,
      email: "not-an-email",
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.fields.email).toMatch(/valid email/i);
  });

  it("rejects oversize fields", () => {
    const name = validateAccessRequestFields({
      ...valid,
      name: "A".repeat(MAX_NAME_LENGTH + 1),
    });
    expect(name.ok).toBe(false);
    const note = validateAccessRequestFields({
      ...valid,
      note: "n".repeat(MAX_NOTE_LENGTH + 1),
    });
    expect(note.ok).toBe(false);
  });

  it("rejects CR/LF in name or email (header injection)", () => {
    expect(containsHeaderUnsafe("Ada\r\nBcc: evil@example.com")).toBe(true);
    const name = validateAccessRequestFields({
      ...valid,
      name: "Ada\r\nBcc: evil@example.com",
    });
    expect(name.ok).toBe(false);
    const email = validateAccessRequestFields({
      ...valid,
      email: "ada@sj.com\r\nCc: evil@example.com",
    });
    expect(email.ok).toBe(false);
    expect(stripHeaderUnsafe("Ada\r\nBcc: x")).toBe("Ada Bcc: x");
  });
});

describe("parseAccessRequestJson", () => {
  it("rejects a missing or non-JSON content type", async () => {
    const missing = await parseAccessRequestJson(
      new Request("https://example.com/api/access-request", {
        method: "POST",
        body: "{}",
      }),
    );
    expect(missing).toEqual({ ok: false, status: 415 });
    const html = await parseAccessRequestJson(
      new Request("https://example.com/api/access-request", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "{}",
      }),
    );
    expect(html).toEqual({ ok: false, status: 415 });
    expect(contentTypeIsJson("application/json; charset=utf-8")).toBe(true);
  });

  it("rejects an oversize body", async () => {
    const result = await parseAccessRequestJson(
      new Request("https://example.com/api/access-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: `"${"x".repeat(MAX_BODY_BYTES)}"`,
      }),
    );
    expect(result).toEqual({ ok: false, status: 413 });
  });

  it("rejects a declared Content-Length over the byte cap", () => {
    expect(
      declaredContentLengthOverCap(
        new Headers({ "content-length": String(MAX_BODY_BYTES + 1) }),
      ),
    ).toBe(true);
    expect(
      declaredContentLengthOverCap(
        new Headers({ "content-length": String(MAX_BODY_BYTES) }),
      ),
    ).toBe(false);
  });

  it("aborts a chunked oversize body without pulling the rest", async () => {
    let pulls = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls > 40) {
          controller.close();
          return;
        }
        controller.enqueue(new Uint8Array(64 * 1024).fill(120));
      },
    });
    const init = {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
      duplex: "half",
    };
    const result = await parseAccessRequestJson(
      new Request("https://example.com/api/access-request", init as RequestInit),
    );
    expect(result).toEqual({ ok: false, status: 413 });
    expect(pulls).toBeLessThan(8);
  });

  it("rejects invalid JSON", async () => {
    const result = await parseAccessRequestJson(
      new Request("https://example.com/api/access-request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{",
      }),
    );
    expect(result).toEqual({ ok: false, status: 400 });
  });
});

describe("honeypot and copy", () => {
  it("treats a filled website field as a bot", () => {
    expect(isHoneypotFilled("https://spam.example")).toBe(true);
    expect(isHoneypotFilled("  ")).toBe(false);
    expect(isHoneypotFilled(undefined)).toBe(false);
  });

  it("keeps confirmation copy generic", () => {
    expect(ACCESS_REQUEST_CONFIRMATION.toLowerCase()).not.toMatch(
      /allowlist|already|member|denied/,
    );
    const body = formatAccessRequestBody({
      name: "Ada",
      email: "ada@sj.com",
      note: "Friend of the league.",
    });
    expect(body).toContain("ada@sj.com");
    expect(body).toContain("Friend of the league.");
  });
});

describe("sliding-window rate limit", () => {
  it("returns 429-shaped retryAfter after the cap and stays bounded", () => {
    const store = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 2,
      maxKeys: 3,
    });
    const t0 = 1_000_000;
    expect(store.take("a", t0).ok).toBe(true);
    expect(store.take("a", t0 + 1).ok).toBe(true);
    const blocked = store.take("a", t0 + 2);
    expect(blocked.ok).toBe(false);
    if (blocked.ok) return;
    expect(blocked.retryAfterSec).toBeGreaterThanOrEqual(1);

    expect(store.take("b", t0).ok).toBe(true);
    expect(store.take("c", t0).ok).toBe(true);
    expect(store.size()).toBe(3);
    expect(store.take("d", t0).ok).toBe(false);
    expect(store.size()).toBe(3);
  });

  it("drops expired keys so a new key can enter a full map", () => {
    const store = createSlidingWindowLimiter({
      windowMs: 10,
      maxHits: 2,
      maxKeys: 2,
    });
    expect(store.take("a", 0).ok).toBe(true);
    expect(store.take("b", 0).ok).toBe(true);
    expect(store.take("c", 20).ok).toBe(true);
    expect(store.size()).toBe(1);
  });

  it("throttles per IP and per email independently", () => {
    const ip = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      maxKeys: 8,
    });
    const email = createSlidingWindowLimiter({
      ...ACCESS_REQUEST_EMAIL_LIMIT,
      maxHits: 1,
      windowMs: 60_000,
    });
    const instance = createSlidingWindowLimiter({
      ...ACCESS_REQUEST_INSTANCE_LIMIT,
      maxHits: 20,
      windowMs: 60_000,
    });
    const first = takeAccessRequestSlots({
      ipKey: "ip:1.1.1.1",
      emailKey: "email:ada@sj.com",
      now: 5_000,
      ipStore: ip,
      emailStore: email,
      instanceStore: instance,
    });
    expect(first.ok).toBe(true);
    const second = takeAccessRequestSlots({
      ipKey: "ip:1.1.1.1",
      emailKey: "email:ada@sj.com",
      now: 5_001,
      ipStore: ip,
      emailStore: email,
      instanceStore: instance,
    });
    expect(second.ok).toBe(false);
    if (second.ok) return;
    expect(second.retryAfterSec).toBeGreaterThanOrEqual(1);
  });

  it("keys IP throttle on the rightmost X-Forwarded-For hop", () => {
    const spoofed = new Request("https://example.com/api/access-request", {
      headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.7" },
    });
    expect(clientIpKey(spoofed)).toBe("ip:198.51.100.7");
    const realIpOnly = new Request("https://example.com/api/access-request", {
      headers: { "x-real-ip": "203.0.113.9" },
    });
    expect(clientIpKey(realIpOnly)).toBe("ip:unknown");
  });

  it("caps the whole instance even when IP and email keys rotate", () => {
    const ip = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 50,
      maxKeys: 50,
    });
    const email = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 50,
      maxKeys: 50,
    });
    const instance = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 2,
      maxKeys: 1,
    });
    expect(
      takeAccessRequestSlots({
        ipKey: "ip:1",
        emailKey: "email:a@sj.com",
        now: 1,
        ipStore: ip,
        emailStore: email,
        instanceStore: instance,
      }).ok,
    ).toBe(true);
    expect(
      takeAccessRequestSlots({
        ipKey: "ip:2",
        emailKey: "email:b@sj.com",
        now: 2,
        ipStore: ip,
        emailStore: email,
        instanceStore: instance,
      }).ok,
    ).toBe(true);
    const blocked = takeAccessRequestSlots({
      ipKey: "ip:3",
      emailKey: "email:c@sj.com",
      now: 3,
      ipStore: ip,
      emailStore: email,
      instanceStore: instance,
    });
    expect(blocked.ok).toBe(false);
  });

  it("does not consume instance quota when a single IP is already throttled", () => {
    const ip = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 1,
      maxKeys: 8,
    });
    const email = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 10,
      maxKeys: 8,
    });
    const instance = createSlidingWindowLimiter({
      windowMs: 60_000,
      maxHits: 2,
      maxKeys: 1,
    });
    expect(
      takeAccessRequestSlots({
        ipKey: "ip:flood",
        emailKey: "email:bot1@sj.com",
        now: 1,
        ipStore: ip,
        emailStore: email,
        instanceStore: instance,
      }).ok,
    ).toBe(true);
    for (let i = 0; i < 10; i += 1) {
      expect(
        takeAccessRequestSlots({
          ipKey: "ip:flood",
          emailKey: `email:bot${i + 2}@sj.com`,
          now: 2 + i,
          ipStore: ip,
          emailStore: email,
          instanceStore: instance,
        }).ok,
      ).toBe(false);
    }
    expect(
      takeAccessRequestSlots({
        ipKey: "ip:legit",
        emailKey: "email:member@sj.com",
        now: 20,
        ipStore: ip,
        emailStore: email,
        instanceStore: instance,
      }).ok,
    ).toBe(true);
  });
});
