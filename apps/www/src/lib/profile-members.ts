/**
 * Self-service profile fields stored in hub_members.json.
 * Mirrors the hub's validation + setters so www /profile writes the same file.
 */

export type HubMemberRole = "admin" | "member";

export type HubMemberTeamLink = {
  league_id: string;
  team_id: number;
  team_name?: string;
  league_name?: string;
};

export type HubMember = {
  email: string;
  role: HubMemberRole;
  teams: HubMemberTeamLink[];
  display_name?: string;
  image_url?: string;
  avatar_url?: string;
  bio?: string;
  created_at: string;
  updated_at: string;
};

const IMAGE_URL_MAX = 512;

export const DISPLAY_NAME_MIN = 2;
export const DISPLAY_NAME_MAX = 24;
const DISPLAY_NAME_RE = /^[A-Za-z0-9 ._'-]+$/;
export const BIO_MAX = 280;

export type HubMembersFile = {
  schema_version: 1;
  updated_at: string;
  members: HubMember[];
};

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function emptyMembersFile(now = new Date()): HubMembersFile {
  return {
    schema_version: 1,
    updated_at: now.toISOString(),
    members: [],
  };
}

export function parseMembersFile(raw: unknown): HubMembersFile {
  const parsed = raw as Partial<HubMembersFile> | null;
  if (!parsed || !Array.isArray(parsed.members)) return emptyMembersFile();
  const members: HubMember[] = [];
  for (const row of parsed.members) {
    const email = typeof row?.email === "string" ? normalizeEmail(row.email) : "";
    if (!email || !email.includes("@")) continue;
    members.push({
      email,
      role: row.role === "admin" ? "admin" : "member",
      teams: Array.isArray(row.teams) ? row.teams : [],
      display_name: row.display_name,
      image_url: row.image_url,
      avatar_url: row.avatar_url,
      bio: row.bio,
      created_at: row.created_at || parsed.updated_at || new Date().toISOString(),
      updated_at: row.updated_at || parsed.updated_at || new Date().toISOString(),
    });
  }
  return {
    schema_version: 1,
    updated_at: parsed.updated_at || new Date().toISOString(),
    members,
  };
}

export function parseAllowedEmailsEnv(raw: string | undefined): string[] {
  return (raw || "")
    .split(",")
    .map((email) => normalizeEmail(email))
    .filter(Boolean);
}

export function effectiveAllowlist(
  envEmails: string[],
  file: HubMembersFile | null,
): Set<string> {
  const allow = new Set(envEmails);
  for (const member of file?.members ?? []) {
    allow.add(normalizeEmail(member.email));
  }
  return allow;
}

export function findMember(
  file: HubMembersFile,
  email: string,
): HubMember | undefined {
  const key = normalizeEmail(email);
  return file.members.find((m) => m.email === key);
}

export function validateDisplayName(raw: string): string {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return "";
  if (name.length < DISPLAY_NAME_MIN || name.length > DISPLAY_NAME_MAX) {
    throw new Error(
      `username must be ${DISPLAY_NAME_MIN}–${DISPLAY_NAME_MAX} characters`,
    );
  }
  if (!DISPLAY_NAME_RE.test(name)) {
    throw new Error(
      "username can only use letters, numbers, spaces, and . _ ' -",
    );
  }
  return name;
}

export function slugifyProfileHandle(raw: string): string {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/['.]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
  return slug || "member";
}

export function memberProfileHandle(member: Pick<HubMember, "display_name" | "email">): string {
  const custom = member.display_name?.trim();
  if (custom) return slugifyProfileHandle(custom);
  const local = member.email.split("@")[0] || "member";
  return slugifyProfileHandle(local);
}

export function assertUniqueProfileHandle(
  file: HubMembersFile,
  email: string,
  displayName: string,
): void {
  const self = normalizeEmail(email);
  const validated = validateDisplayName(displayName);
  const next: HubMember = {
    email: self,
    role: "member",
    teams: [],
    created_at: "",
    updated_at: "",
  };
  if (validated) next.display_name = validated;
  const slug = memberProfileHandle(next);
  for (const other of file.members) {
    if (normalizeEmail(other.email) === self) continue;
    if (memberProfileHandle(other) === slug) {
      throw new Error("that username is already taken");
    }
  }
}

export function validateImageUrl(raw: string): string {
  if (/[\r\n]/.test(raw)) {
    throw new Error("image URL must not contain control characters");
  }
  const url = raw.trim();
  if (!url) return "";
  if (url.length > IMAGE_URL_MAX) {
    throw new Error(`image URL must be ≤ ${IMAGE_URL_MAX} characters`);
  }
  if (!/^https:\/\//i.test(url)) {
    throw new Error("image URL must be https");
  }
  if (/[\u0000-\u001f\u007f]/.test(url)) {
    throw new Error("image URL must not contain control characters");
  }
  return url;
}

export function bioCharCount(text: string): number {
  return [...text].length;
}

export function clampBioInput(raw: string): string {
  const chars = [...raw];
  return chars.length <= BIO_MAX ? raw : chars.slice(0, BIO_MAX).join("");
}

export function validateBio(raw: string): string {
  const text = [...raw.replace(/\r\n?/g, "\n")]
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      if (ch === "\n" || ch === "\t") return true;
      return code >= 32 && code !== 127;
    })
    .join("")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trimEnd())
    .join("\n")
    .trim();
  if (!text) return "";
  if (bioCharCount(text) > BIO_MAX) {
    throw new Error(`bio must be ≤ ${BIO_MAX} characters`);
  }
  return text;
}

export function memberAvatarUrl(
  member: Pick<HubMember, "avatar_url" | "image_url"> | null | undefined,
): string | undefined {
  const pick = member?.avatar_url?.trim() || member?.image_url?.trim();
  return pick && /^https:\/\//i.test(pick) ? pick : undefined;
}

export function upsertMember(
  file: HubMembersFile,
  input: {
    email: string;
    role?: HubMemberRole;
    teams?: HubMemberTeamLink[];
    display_name?: string | null;
    image_url?: string | null;
    bio?: string | null;
    avatar_url?: string | null;
  },
  now = new Date(),
): HubMembersFile {
  const email = normalizeEmail(input.email);
  if (!email || !email.includes("@")) {
    throw new Error("valid email is required");
  }
  const iso = now.toISOString();
  const existing = findMember(file, email);

  let display_name: string | undefined = existing?.display_name;
  if (input.display_name !== undefined) {
    const validated = validateDisplayName(input.display_name ?? "");
    display_name = validated || undefined;
  }

  let image_url: string | undefined = existing?.image_url;
  if (input.image_url !== undefined) {
    const validated = validateImageUrl(input.image_url ?? "");
    image_url = validated || undefined;
  }

  let avatar_url: string | undefined = existing?.avatar_url;
  if (input.avatar_url !== undefined) {
    const validated = validateImageUrl(input.avatar_url ?? "");
    avatar_url = validated || undefined;
  }

  let bio: string | undefined = existing?.bio;
  if (input.bio !== undefined) {
    const validated = validateBio(input.bio ?? "");
    bio = validated || undefined;
  }

  const next: HubMember = existing
    ? {
        ...existing,
        role: input.role ?? existing.role,
        teams: input.teams ?? existing.teams,
        updated_at: iso,
      }
    : {
        email,
        role: input.role ?? "member",
        teams: input.teams ?? [],
        created_at: iso,
        updated_at: iso,
      };

  if (display_name) next.display_name = display_name;
  else delete next.display_name;

  if (image_url) next.image_url = image_url;
  else delete next.image_url;

  if (bio) next.bio = bio;
  else delete next.bio;

  if (avatar_url) next.avatar_url = avatar_url;
  else delete next.avatar_url;

  const members = existing
    ? file.members.map((m) => (m.email === email ? next : m))
    : [...file.members, next];

  return {
    schema_version: 1,
    updated_at: iso,
    members: members.sort((a, b) => a.email.localeCompare(b.email)),
  };
}

export function setMemberDisplayName(
  file: HubMembersFile,
  email: string,
  displayName: string,
  now = new Date(),
): HubMembersFile {
  assertUniqueProfileHandle(file, email, displayName);
  return upsertMember(file, { email, display_name: displayName }, now);
}

export function setMemberBio(
  file: HubMembersFile,
  email: string,
  bio: string,
  now = new Date(),
): HubMembersFile {
  return upsertMember(file, { email, bio }, now);
}

export function setMemberAvatarUrl(
  file: HubMembersFile,
  email: string,
  avatarUrl: string,
  now = new Date(),
): HubMembersFile {
  return upsertMember(file, { email, avatar_url: avatarUrl }, now);
}
