import { NextResponse } from "next/server";

import { encryptSecret } from "@/lib/crypto";
import { fetchGithubUser } from "@/lib/github";
import {
  DEFAULT_OAUTH_RETURN_TO,
  exchangeGithubCode,
  oauthFinishPath,
  readOauthState,
} from "@/lib/github-oauth";
import { getVibeActor } from "@/lib/session";
import { getVibeSiteConfig } from "@/lib/site";
import { mutateVibeDocument } from "@/lib/vibe-store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const site = getVibeSiteConfig().siteUrl;
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const parsed = state ? readOauthState(state) : null;
  const returnTo = parsed?.returnTo ?? DEFAULT_OAUTH_RETURN_TO;
  const actor = await getVibeActor();
  if (!code || !parsed || !actor || actor.email !== parsed.email) {
    return NextResponse.redirect(
      `${site}${oauthFinishPath(returnTo, "github-denied")}`,
    );
  }
  try {
    const token = await exchangeGithubCode(code);
    const user = await fetchGithubUser(token);
    await mutateVibeDocument(
      { ...actor, name: user.login },
      (doc) => ({
        ...doc,
        github: {
          ...doc.github,
          login: user.login,
          user_id: user.id,
          access_token_enc: encryptSecret(token),
          token_kind: "oauth",
          last_sync_error: null,
        },
      }),
    );
    return NextResponse.redirect(
      `${site}${oauthFinishPath(returnTo, "connected")}`,
    );
  } catch {
    return NextResponse.redirect(
      `${site}${oauthFinishPath(returnTo, "github-exchange")}`,
    );
  }
}
