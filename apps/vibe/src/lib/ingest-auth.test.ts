import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it } from "vitest";

import { actorForIngestRequest } from "./ingest-auth";
import { generateIngestToken, hashIngestToken, tokenPrefix } from "./ingest-token";
import { emptyVibeDocument } from "./vibe-document";
import {
  deleteVibeDocument,
  mutateVibeDocument,
  vibeDocumentPath,
} from "./vibe-store";

const dirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), prefix));
  dirs.push(dir);
  return dir;
}

function bearerRequest(token: string): Request {
  return new Request("https://vibe.strictlyjayers.com/api/ingest/health", {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
  });
}

describe("vibe ingest auth hardening", () => {
  const savedEnv = {
    SJ_VIBE_DIR: process.env.SJ_VIBE_DIR,
    SJ_HUB_DIR: process.env.SJ_HUB_DIR,
    ALLOWED_EMAILS: process.env.ALLOWED_EMAILS,
    AUTH_DEV_BYPASS: process.env.AUTH_DEV_BYPASS,
  };

  afterEach(() => {
    for (const [key, val] of Object.entries(savedEnv)) {
      if (val === undefined) delete process.env[key];
      else process.env[key] = val;
    }
    for (const dir of dirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("authenticates an allowlisted member via O(1) token index and blocks revoked members", async () => {
    const vibeDir = makeTempDir("vibe-auth-");
    const hubDir = makeTempDir("vibe-hub-");
    process.env.SJ_VIBE_DIR = vibeDir;
    process.env.SJ_HUB_DIR = hubDir;
    process.env.AUTH_DEV_BYPASS = "0";
    process.env.ALLOWED_EMAILS = "member@example.com";

    const actor = {
      email: "member@example.com",
      name: "Member",
      image: null,
      source: "session" as const,
    };
    const token = generateIngestToken();
    const tokenHash = hashIngestToken(token);
    await mutateVibeDocument(actor, (doc) => ({
      ...doc,
      ingest: {
        token_hash: tokenHash,
        token_prefix: tokenPrefix(token),
        created_at: new Date().toISOString(),
      },
    }));

    expect(existsSync(path.join(vibeDir, "tokens", `${tokenHash}.json`))).toBe(true);

    const ok = await actorForIngestRequest(bearerRequest(token));
    expect(ok?.email).toBe("member@example.com");

    // Revoking member from allowlist immediately invalidates ingest access.
    process.env.ALLOWED_EMAILS = "other@example.com";
    const revoked = await actorForIngestRequest(bearerRequest(token));
    expect(revoked).toBeNull();
  });

  it("cleans up old token index entries on rotation and document deletion", async () => {
    const vibeDir = makeTempDir("vibe-rot-");
    const hubDir = makeTempDir("vibe-hub-");
    process.env.SJ_VIBE_DIR = vibeDir;
    process.env.SJ_HUB_DIR = hubDir;
    process.env.AUTH_DEV_BYPASS = "0";
    process.env.ALLOWED_EMAILS = "member@example.com";

    const actor = {
      email: "member@example.com",
      name: "Member",
      image: null,
      source: "session" as const,
    };
    const token1 = generateIngestToken();
    const hash1 = hashIngestToken(token1);
    await mutateVibeDocument(actor, (doc) => ({
      ...doc,
      ingest: {
        token_hash: hash1,
        token_prefix: tokenPrefix(token1),
        created_at: new Date().toISOString(),
      },
    }));

    const token2 = generateIngestToken();
    const hash2 = hashIngestToken(token2);
    await mutateVibeDocument(actor, (doc) => ({
      ...doc,
      ingest: {
        token_hash: hash2,
        token_prefix: tokenPrefix(token2),
        created_at: new Date().toISOString(),
      },
    }));

    expect(existsSync(path.join(vibeDir, "tokens", `${hash1}.json`))).toBe(false);
    expect(existsSync(path.join(vibeDir, "tokens", `${hash2}.json`))).toBe(true);
    expect(await actorForIngestRequest(bearerRequest(token1))).toBeNull();
    expect((await actorForIngestRequest(bearerRequest(token2)))?.email).toBe(
      "member@example.com",
    );

    await deleteVibeDocument(actor.email);
    expect(existsSync(path.join(vibeDir, "tokens", `${hash2}.json`))).toBe(false);
    expect(await actorForIngestRequest(bearerRequest(token2))).toBeNull();
  });

  it("backfills legacy users once when tokens/ index has not been created yet", async () => {
    const vibeDir = makeTempDir("vibe-legacy-");
    const hubDir = makeTempDir("vibe-hub-");
    process.env.SJ_VIBE_DIR = vibeDir;
    process.env.SJ_HUB_DIR = hubDir;
    process.env.AUTH_DEV_BYPASS = "0";
    process.env.ALLOWED_EMAILS = "legacy@example.com";

    const token = generateIngestToken();
    const doc = emptyVibeDocument("legacy@example.com", { displayName: "Legacy" });
    doc.ingest = {
      token_hash: hashIngestToken(token),
      token_prefix: tokenPrefix(token),
      created_at: new Date().toISOString(),
    };
    const userPath = vibeDocumentPath("legacy@example.com", vibeDir);
    mkdirSync(path.dirname(userPath), { recursive: true });
    writeFileSync(userPath, JSON.stringify(doc), "utf8");

    const resolved = await actorForIngestRequest(bearerRequest(token));
    expect(resolved?.email).toBe("legacy@example.com");
    expect(existsSync(path.join(vibeDir, "tokens", ".migrated"))).toBe(true);
  });

  it("aborts backfill without writing .migrated if indexing a token fails", async () => {
    const vibeDir = makeTempDir("vibe-fail-");
    const hubDir = makeTempDir("vibe-hub-");
    process.env.SJ_VIBE_DIR = vibeDir;
    process.env.SJ_HUB_DIR = hubDir;
    process.env.AUTH_DEV_BYPASS = "0";
    process.env.ALLOWED_EMAILS = "legacy@example.com";

    const token = generateIngestToken();
    const tokenHash = hashIngestToken(token);
    const doc = emptyVibeDocument("legacy@example.com", { displayName: "Legacy" });
    doc.ingest = {
      token_hash: tokenHash,
      token_prefix: tokenPrefix(token),
      created_at: new Date().toISOString(),
    };
    const userPath = vibeDocumentPath("legacy@example.com", vibeDir);
    mkdirSync(path.dirname(userPath), { recursive: true });
    writeFileSync(userPath, JSON.stringify(doc), "utf8");

    // Force atomicWrite rename failure by placing a directory at the target file path.
    const collidingDir = path.join(vibeDir, "tokens", `${tokenHash}.json`);
    mkdirSync(collidingDir, { recursive: true });

    await expect(
      actorForIngestRequest(bearerRequest("vs_unknown_trigger_backfill")),
    ).rejects.toThrow();
    expect(existsSync(path.join(vibeDir, "tokens", ".migrated"))).toBe(false);
  });
});
