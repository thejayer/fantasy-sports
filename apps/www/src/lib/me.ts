import { meResponse, safeAvatar, type MeResponse, type MenuUser } from "@/lib/account-menu";
import { getBetsActor } from "@/lib/session";
import { getSiteConfig } from "@/lib/site";

/** Display name and avatar of whoever is signed in and still allowlisted. */
export async function currentMenuUser(): Promise<MenuUser | null> {
  try {
    const actor = await getBetsActor();
    if (!actor) return null;
    return { name: actor.name, image: safeAvatar(actor.image) };
  } catch {
    return null;
  }
}

export async function getMe(): Promise<MeResponse> {
  const { fantasyHubUrl, casinoEnabled } = getSiteConfig();
  return meResponse(await currentMenuUser(), { fantasyHubUrl, casinoEnabled });
}
