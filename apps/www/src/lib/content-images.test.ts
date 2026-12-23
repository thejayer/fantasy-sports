import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const getBetsActor = vi.fn();

vi.mock("@/lib/session", () => ({
  getBetsActor: () => getBetsActor(),
}));

async function loadImages() {
  vi.resetModules();
  return import("./content-images");
}

beforeEach(() => {
  getBetsActor.mockReset();
  getBetsActor.mockResolvedValue(null);
});

afterEach(() => {
  getBetsActor.mockReset();
});

describe("resolveContentImage", () => {
  it("allows known people portraits and the hero JPEG", async () => {
    const { resolveContentImage } = await loadImages();
    expect(resolveContentImage("people", "elon.jpg")?.endsWith("elon.jpg")).toBe(
      true,
    );
    expect(
      resolveContentImage("hero", "hero-atmosphere.jpg")?.endsWith(
        "hero-atmosphere.jpg",
      ),
    ).toBe(true);
  });

  it("rejects path traversal and unknown files", async () => {
    const { resolveContentImage } = await loadImages();
    for (const file of [
      "../favicon.ico",
      "..%2f..%2ffavicon.ico",
      "elon.jpg/../elon.jpg",
      "./elon.jpg",
      "elon.png",
      "not-a-person.jpg",
      "ELON.JPG",
    ]) {
      expect(resolveContentImage("people", file)).toBeNull();
    }
    expect(resolveContentImage("hero", "elon.jpg")).toBeNull();
    expect(resolveContentImage("people", "hero-atmosphere.jpg")).toBeNull();
  });
});

describe("serveContentImage", () => {
  it("returns 401 when the viewer is unsigned or revoked", async () => {
    getBetsActor.mockResolvedValue(null);
    const { serveContentImage } = await loadImages();
    const res = await serveContentImage("people", "elon.jpg");
    expect(res.status).toBe(401);
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("serves allowlisted JPEGs to a member", async () => {
    getBetsActor.mockResolvedValue({
      email: "ada@sj.com",
      name: "Ada",
      image: null,
      source: "session",
    });
    const { serveContentImage } = await loadImages();
    const people = await serveContentImage("people", "elon.jpg");
    expect(people.status).toBe(200);
    expect(people.headers.get("content-type")).toBe("image/jpeg");
    const hero = await serveContentImage("hero", "hero-atmosphere.jpg");
    expect(hero.status).toBe(200);
  });

  it("404s unknown files even for a member", async () => {
    getBetsActor.mockResolvedValue({
      email: "ada@sj.com",
      name: "Ada",
      image: null,
      source: "session",
    });
    const { serveContentImage } = await loadImages();
    const res = await serveContentImage("people", "nope.jpg");
    expect(res.status).toBe(404);
  });
});
