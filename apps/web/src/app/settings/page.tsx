import { redirect } from "next/navigation";

import { getHubSiteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

/** Profile editing lives on www /profile. */
export default function SettingsRedirect() {
  const { communitySiteUrl } = getHubSiteConfig();
  redirect(`${communitySiteUrl}/profile`);
}
