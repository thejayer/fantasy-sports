/**
 * Self-service profile updates (username + bio + avatar) on www /profile.
 * Writes the same hub_members.json the fantasy hub uses. GCS mode (Vercel)
 * forwards to the hub API with the caller's cookies.
 */

import { NextResponse } from "next/server";

import { contentTypeIsJson } from "@/lib/access-request";
import { dataSourceMode } from "@/lib/data-source";
import { updateHubMembers } from "@/lib/members-store";
import {
  effectiveAllowlist,
  parseAllowedEmailsEnv,
  setMemberAvatarUrl,
  setMemberBio,
  setMemberDisplayName,
  validateBio,
  validateDisplayName,
  validateImageUrl,
} from "@/lib/profile-members";
import { getBetsActor, devBypassEnabled } from "@/lib/session";
import { isSameOriginRequest } from "@/lib/signout-chain";
import { getSiteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

type Body = {
  display_name?: string;
  bio?: string;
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

async function proxyToHub(request: Request): Promise<Response> {
  const { fantasyHubUrl, siteUrl } = getSiteConfig();
  const cookie = request.headers.get("cookie") ?? "";
  const body = await request.text();
  // Browser Origin already passed www's same-origin check. Forward it so
  // hub can allow communitySiteUrl (Vercel → Cloud Run is a new fetch, so
  // it would otherwise have neither Origin nor Sec-Fetch-Site). Fall back
  // to this site's URL when the browser omitted Origin (Sec-Fetch-Site).
  const origin = request.headers.get("origin")?.trim() || siteUrl;
  const res = await fetch(`${fantasyHubUrl}/api/profile`, {
    method: "PATCH",
    headers: {
      "content-type": "application/json",
      cookie,
      origin,
    },
    body,
    redirect: "manual",
  });
  const text = await res.text();
  return new NextResponse(text, {
    status: res.status,
    headers: {
      "content-type": res.headers.get("content-type") ?? "application/json",
    },
  });
}

export async function PATCH(request: Request) {
  const { siteUrl } = getSiteConfig();
  if (!isSameOriginRequest(request, siteUrl)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!contentTypeIsJson(request.headers.get("content-type"))) {
    return NextResponse.json(
      { error: "unsupported media type" },
      { status: 415 },
    );
  }

  if (dataSourceMode() === "gcs") {
    return proxyToHub(request);
  }

  const actor = await getBetsActor();
  if (!actor?.email) {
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
    if (body.display_name !== undefined) validateDisplayName(body.display_name);
    if (body.bio !== undefined) validateBio(body.bio);
    if (body.avatar_url !== undefined) validateImageUrl(body.avatar_url);

    const email = actor.email.trim().toLowerCase();
    const written = await updateHubMembers((file) => {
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
    const member = written.members.find((m) => m.email === email);
    return NextResponse.json({
      display_name: member?.display_name ?? null,
      name: member?.display_name ?? actor.name,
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
