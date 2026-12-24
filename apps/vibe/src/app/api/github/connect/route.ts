import { NextResponse } from "next/server";

import {
  createOauthState,
  githubAuthorizeUrl,
  oauthFinishPath,
  sanitizeOauthReturnTo,
} from "@/lib/github-oauth";
import { getVibeActor } from "@/lib/session";
import { getVibeSiteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const site = getVibeSiteConfig().siteUrl;
  const actor = await getVibeActor();
  const returnTo = sanitizeOauthReturnTo(
    new URL(request.url).searchParams.get("returnTo"),
  );
  if (!actor) {
    return NextResponse.redirect(`${site}/login`);
  }
  if (!process.env.GITHUB_CLIENT_ID) {
    return NextResponse.redirect(
      `${site}${oauthFinishPath(returnTo, "github-oauth-unconfigured")}`,
    );
  }
  const url = githubAuthorizeUrl(createOauthState(actor.email, Date.now(), returnTo));
  return NextResponse.redirect(url);
}
