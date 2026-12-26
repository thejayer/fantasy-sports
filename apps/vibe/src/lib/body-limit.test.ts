import { describe, expect, it } from "vitest";

import { contentLengthOverCap, readTextCapped } from "./body-limit";

describe("body-limit", () => {
  it("flags oversize Content-Length headers", () => {
    expect(contentLengthOverCap(new Headers({ "content-length": "101" }), 100)).toBe(true);
    expect(contentLengthOverCap(new Headers({ "content-length": "100" }), 100)).toBe(false);
    expect(contentLengthOverCap(new Headers(), 100)).toBe(false);
  });

  it("rejects oversize streamed bodies with 413 without buffering more", async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode("123456"));
        controller.enqueue(new TextEncoder().encode("789012"));
        controller.close();
      },
    });
    const req = new Request("http://localhost/api/ingest/health", {
      method: "POST",
      body: stream,
      duplex: "half",
    } as RequestInit & { duplex: "half" });
    expect(await readTextCapped(req, 10)).toEqual({ ok: false, status: 413 });
  });

  it("decodes valid UTF-8 bodies within the cap", async () => {
    const req = new Request("http://localhost/api/ingest/health", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    });
    expect(await readTextCapped(req, 64)).toEqual({
      ok: true,
      text: '{"ok":true}',
    });
  });
});
