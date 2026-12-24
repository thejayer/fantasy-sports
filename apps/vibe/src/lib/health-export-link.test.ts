import { describe, expect, it } from "vitest";

import {
  buildHealthExportDeepLink,
  HEALTH_EXPORT_SCHEME,
  healthExportHeaderValue,
  healthIngestUrl,
} from "./health-export-link";

const INGEST = "https://vibe.strictlyjayers.com/api/ingest/health";
const TOKEN = "vs_plainTokenNoComma";

describe("healthIngestUrl", () => {
  it("joins site origin to the ingest path and strips trailing slashes", () => {
    expect(healthIngestUrl("https://vibe.strictlyjayers.com/")).toBe(INGEST);
    expect(healthIngestUrl("https://vibe.strictlyjayers.com")).toBe(INGEST);
  });
});

describe("buildHealthExportDeepLink", () => {
  it("emits the official scheme with the required parameter order", () => {
    const link = buildHealthExportDeepLink({ ingestUrl: INGEST, token: TOKEN });
    expect(link).toBeTruthy();
    expect(link!.startsWith(`${HEALTH_EXPORT_SCHEME}?`)).toBe(true);
    const query = link!.slice(HEALTH_EXPORT_SCHEME.length + 1);
    const keys = query.split("&").map((part) => part.split("=")[0]);
    expect(keys).toEqual([
      "url",
      "name",
      "datatype",
      "format",
      "exportversion",
      "period",
      "batchrequests",
      "includeroutes",
      "includeworkoutmetadata",
      "headers",
    ]);
    expect(keys).not.toContain("enabled");
    expect(link).not.toMatch(/enabled=/);
  });

  it("URL-encodes the ingest URL and the token; keeps Bearer%20 in headers", () => {
    const link = buildHealthExportDeepLink({ ingestUrl: INGEST, token: TOKEN });
    const encodedUrl = encodeURIComponent(INGEST);
    expect(link).toContain(`url=${encodedUrl}`);
    expect(link).toContain("name=Vibe%20Split%20Workouts");
    expect(link).toContain("datatype=workouts");
    expect(link).toContain("format=json");
    expect(link).toContain("exportversion=v2");
    expect(link).toContain("period=previous7days");
    expect(link).toContain("batchrequests=true");
    expect(link).toContain("includeroutes=false");
    expect(link).toContain("includeworkoutmetadata=false");
    expect(link).toContain(
      `headers=Authorization,Bearer%20${encodeURIComponent(TOKEN)}`,
    );
    expect(healthExportHeaderValue(TOKEN)).toBe(`Bearer ${TOKEN}`);
  });

  it("encodes reserved characters in the token without introducing commas", () => {
    const token = "vs_plus+slash/equals=";
    const link = buildHealthExportDeepLink({ ingestUrl: INGEST, token });
    expect(link).toContain(`Bearer%20${encodeURIComponent(token)}`);
    expect(link).toContain("Bearer%20vs_plus%2Bslash%2Fequals%3D");
    expect(link!.includes(token)).toBe(false);
  });

  it("returns null when the token contains a comma (headers are comma-split)", () => {
    expect(
      buildHealthExportDeepLink({
        ingestUrl: INGEST,
        token: "vs_abc,def",
      }),
    ).toBeNull();
  });

  it("returns null for blank token or ingest URL", () => {
    expect(buildHealthExportDeepLink({ ingestUrl: INGEST, token: "  " })).toBeNull();
    expect(buildHealthExportDeepLink({ ingestUrl: "", token: TOKEN })).toBeNull();
  });

  it("does not persist the link (pure function, no storage writes)", () => {
    const before =
      typeof globalThis.localStorage === "undefined"
        ? null
        : { ...globalThis.localStorage };
    buildHealthExportDeepLink({ ingestUrl: INGEST, token: TOKEN });
    if (before !== null) {
      expect({ ...globalThis.localStorage }).toEqual(before);
    }
  });
});
