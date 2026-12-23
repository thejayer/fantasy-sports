/**
 * hub_members.json — the same file the fantasy hub writes.
 * Allowlist reads stay fail-soft; self-service profile edits write in fs mode
 * (Cloud Run FUSE). GCS mode (Vercel) proxies to the hub API instead.
 */

import { promises as fs } from "fs";
import path from "path";

import type { MembersFile } from "@/lib/allowlist";
import { dataSourceMode, hubMembersRelPath, readHubText } from "@/lib/data-source";
import { hubDataRoot } from "@/lib/paths";
import {
  emptyMembersFile,
  parseMembersFile,
  type HubMembersFile,
} from "@/lib/profile-members";

export function hubMembersPath(root = hubDataRoot()): string {
  return path.join(root, hubMembersRelPath());
}

export async function readHubMembers(): Promise<MembersFile | null> {
  const raw = await readHubText();
  if (raw === null) return null;
  const parsed = JSON.parse(raw) as MembersFile;
  if (!parsed || !Array.isArray(parsed.members)) return { members: [] };
  return { members: parsed.members };
}

export async function readHubMembersFile(): Promise<HubMembersFile> {
  const raw = await readHubText();
  if (raw === null) return emptyMembersFile();
  return parseMembersFile(JSON.parse(raw));
}

async function atomicWrite(filePath: string, payload: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmp, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  await fs.rename(tmp, filePath);
}

export async function writeHubMembers(
  file: HubMembersFile,
): Promise<HubMembersFile> {
  if (dataSourceMode() === "gcs") {
    throw new Error("profile file writes are fs-only");
  }
  const next: HubMembersFile = {
    schema_version: 1,
    updated_at: file.updated_at || new Date().toISOString(),
    members: file.members,
  };
  await atomicWrite(hubMembersPath(), next);
  return next;
}

let membersMutationChain: Promise<unknown> = Promise.resolve();

export async function updateHubMembers(
  mutator: (file: HubMembersFile) => HubMembersFile,
): Promise<HubMembersFile> {
  const run = membersMutationChain.then(async () => {
    const file = await readHubMembersFile();
    const next = mutator(file);
    if (next === file) return file;
    return writeHubMembers(next);
  });
  membersMutationChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}
