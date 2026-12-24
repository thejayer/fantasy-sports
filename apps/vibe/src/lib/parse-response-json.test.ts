import { describe, expect, it } from "vitest";

import { parseResponseJson } from "@/lib/parse-response-json";

describe("parseResponseJson", () => {
  it("returns JSON on 200", async () => {
    const res = new Response(JSON.stringify({ token: "vs_abc" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
    await expect(parseResponseJson<{ token?: string }>(res)).resolves.toEqual({
      data: { token: "vs_abc" },
      error: null,
    });
  });

  it("uses JSON error on 4xx", async () => {
    const res = new Response(JSON.stringify({ error: "already minted" }), {
      status: 409,
      headers: { "content-type": "application/json" },
    });
    await expect(parseResponseJson<{ error?: string }>(res)).resolves.toEqual({
      data: { error: "already minted" },
      error: "already minted",
    });
  });

  it("falls back to status when the body is HTML", async () => {
    const res = new Response("<html><h1>Bad Gateway</h1></html>", {
      status: 502,
      headers: { "content-type": "text/html" },
    });
    await expect(parseResponseJson(res)).resolves.toEqual({
      data: null,
      error: "Request failed (502).",
    });
  });

  it("falls back to status on empty non-OK body", async () => {
    const res = new Response("", { status: 503 });
    await expect(parseResponseJson(res)).resolves.toEqual({
      data: {},
      error: "Request failed (503).",
    });
  });
});
