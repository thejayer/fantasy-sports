/**
 * Member-only JPEGs that used to live in public/. Serving them from
 * content-images/ through a Route Handler keeps CDNs from bypassing the gate.
 */

import { existsSync, promises as fs } from "node:fs";
import path from "node:path";

import { INFLUENTIAL_PEOPLE } from "@/lib/people";
import { getBetsActor } from "@/lib/session";

const SAFE_FILE = /^[a-z0-9][a-z0-9.-]*\.jpg$/;
export const HERO_ATMOSPHERE_FILE = "hero-atmosphere.jpg";

const PEOPLE_FILES = new Set(
  INFLUENTIAL_PEOPLE.flatMap((person) => {
    const match = person.photo?.match(/^\/people\/([a-z0-9-]+\.jpg)$/);
    return match ? [match[1]] : [];
  }),
);

function contentImagesRoot(): string {
  const cwd = process.cwd();
  const candidates = [
    path.join(cwd, "content-images"),
    path.join(cwd, "apps", "www", "content-images"),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? candidates[0];
}

function isInside(root: string, candidate: string): boolean {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(candidate);
  return resolved === resolvedRoot || resolved.startsWith(resolvedRoot + path.sep);
}

export function resolveContentImage(
  kind: "people" | "hero",
  file: string,
): string | null {
  if (!SAFE_FILE.test(file)) return null;
  if (file.includes("..") || file.includes("/") || file.includes("\\")) {
    return null;
  }
  const root = contentImagesRoot();
  if (kind === "hero") {
    if (file !== HERO_ATMOSPHERE_FILE) return null;
    const resolved = path.resolve(root, file);
    return isInside(root, resolved) ? resolved : null;
  }
  if (!PEOPLE_FILES.has(file)) return null;
  const dir = path.resolve(root, "people");
  const resolved = path.resolve(dir, file);
  return isInside(dir, resolved) ? resolved : null;
}

export async function serveContentImage(
  kind: "people" | "hero",
  file: string,
): Promise<Response> {
  const actor = await getBetsActor();
  if (!actor) {
    return new Response(null, {
      status: 401,
      headers: { "cache-control": "no-store" },
    });
  }
  const fullPath = resolveContentImage(kind, file);
  if (!fullPath) {
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  }
  let body: Buffer;
  try {
    body = await fs.readFile(fullPath);
  } catch {
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "no-store" },
    });
  }
  return new Response(new Uint8Array(body), {
    status: 200,
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
    },
  });
}
