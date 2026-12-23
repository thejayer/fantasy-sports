/**
 * Self-service profile updates (username + bio for /u pages and feed).
 * Distinct from admin /api/admin/members — members may only edit themselves.
 */

import { NextResponse } from "next/server";

import {
  effectiveAllowlist,
  parseAllowedEmailsEnv,
  setMemberAvatarUrl,
  setMemberBio,
  setMemberDisplayName,
  validateBio,
  validateDisplayName,
  validateImageUrl,
} from "@/lib/hub-members";
import { updateHubMembers } from "@/lib/hub-members-store";
import { isSameOriginRequest } from "@/lib/signout-chain";
import { getHubSiteConfig } from "@/lib/site";
import { getViewer } from "@/lib/viewer";
import { requireSession, devBypassEnabled } from "@/lib/session";

export const dynamic = "force-dynamic";

type Body = {
  display_name?: string;
  bio?: string;
  /** HTTPS avatar override; "" clears back to the Google photo. */
  avatar_url?: string;
};

class ProfileAccessDeniedError extends Error {}

function parseProfileBody(raw: unknown): Body | null {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;
  const body: Body = {};
  for (const key of ["display_name", "bio", "avatar_url"] as const) {
    if (!(key in rec)) continue;
    if (typeof rec[key] !== "string") return null;
    body[key] = rec[key];
  }
  return body;
}

function contentTypeIsJson(contentType: string | null): boolean {
  if (!contentType) return false;
  const type = contentType.split(";")[0]?.trim().toLowerCase();
  return type === "application/json";
}

function profileOriginAllowed(request: Request): boolean {
  const { siteUrl, communitySiteUrl } = getHubSiteConfig();
  // Browser calls on the hub, plus the www GCS proxy which forwards the
  // community Origin (Vercel → hub is a new server fetch).
  return (
    isSameOriginRequest(request, siteUrl) ||
    isSameOriginRequest(request, communitySiteUrl)
  );
}

export async function PATCH(request: Request) {
  if (!profileOriginAllowed(request)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!contentTypeIsJson(request.headers.get("content-type"))) {
    return NextResponse.json(
      { error: "unsupported media type" },
      { status: 415 },
    );
  }

  await requireSession();
  const viewer = await getViewer();
  if (!viewer.email) {
    if (devBypassEnabled()) {
      return NextResponse.json(
        { error: "set SJ_DEV_VIEWER_EMAIL to edit a profile under bypass" },
        { status: 400 },
      );
    }
    return NextResponse.json({ error: "sign in required" }, { status: 403 });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }
  const body = parseProfileBody(raw);
  if (!body) {
    return NextResponse.json({ error: "invalid JSON" }, { status: 400 });
  }

  if (
    body.display_name === undefined &&
    body.bio === undefined &&
    body.avatar_url === undefined
  ) {
    return NextResponse.json(
      { error: "display_name, bio, or avatar_url is required" },
      { status: 400 },
    );
  }

  try {
    // Validate before touching disk so bad input never enters the write queue.
    if (body.display_name !== undefined) validateDisplayName(body.display_name);
    if (body.bio !== undefined) validateBio(body.bio);
    if (body.avatar_url !== undefined) validateImageUrl(body.avatar_url);

    const email = viewer.email.trim().toLowerCase();
    const written = await updateHubMembers((file) => {
      // Authorize against the latest file inside the mutation queue: a valid
      // session may outlive membership removal and must not recreate that row.
      if (
        !devBypassEnabled() &&
        !effectiveAllowlist(
          parseAllowedEmailsEnv(process.env.ALLOWED_EMAILS),
          file,
        ).has(email)
      ) {
        throw new ProfileAccessDeniedError("membership required");
      }
      let next = file;
      if (body.display_name !== undefined) {
        next = setMemberDisplayName(next, email, body.display_name);
      }
      if (body.bio !== undefined) {
        next = setMemberBio(next, email, body.bio);
      }
      if (body.avatar_url !== undefined) {
        next = setMemberAvatarUrl(next, email, body.avatar_url);
      }
      return next;
    });
    const member = written.members.find(
      (m) => m.email === email.toLowerCase(),
    );
    return NextResponse.json({
      display_name: member?.display_name ?? null,
      name: member?.display_name ?? viewer.name,
      bio: member?.bio ?? null,
      avatar_url: member?.avatar_url ?? null,
    });
  } catch (err) {
    if (err instanceof ProfileAccessDeniedError) {
      return NextResponse.json({ error: err.message }, { status: 403 });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "failed to save profile" },
      { status: 400 },
    );
  }
}
