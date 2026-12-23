import type { Metadata } from "next";

import { AppearanceSettings } from "@/components/AppearanceSettings";
import { CasinoStats } from "@/components/CasinoStats";
import { LinkedTeams } from "@/components/LinkedTeams";
import { ModLinks } from "@/components/ModLinks";
import { ProfileAvatarForm } from "@/components/ProfileAvatarForm";
import { ProfileBioForm } from "@/components/ProfileBioForm";
import { ProfileShell, type ProfileSection } from "@/components/ProfileShell";
import { ProfileUsernameForm } from "@/components/ProfileUsernameForm";
import { SignOutButton } from "@/components/SignOutButton";
import { initialsOf, safeAvatar } from "@/lib/account-menu";
import { readHubMembersFile } from "@/lib/members-store";
import { isCasinoMod } from "@/lib/profile-mod";
import {
  findMember,
  memberAvatarUrl,
  memberProfileHandle,
} from "@/lib/profile-members";
import { requireBetsActor } from "@/lib/session";
import { getSiteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Profile",
  robots: { index: false, follow: false },
};

export default async function ProfilePage() {
  const actor = await requireBetsActor("/profile");
  const { fantasyHubUrl, casinoEnabled } = getSiteConfig();
  const mod = casinoEnabled ? await isCasinoMod() : false;
  const members = await readHubMembersFile().catch(() => null);
  const member = members ? findMember(members, actor.email) : undefined;
  const displayName =
    member?.display_name?.trim() ||
    actor.name?.trim() ||
    actor.email.split("@")[0] ||
    "Member";
  const image =
    safeAvatar(memberAvatarUrl(member) ?? null) || safeAvatar(actor.image);
  const handle = member ? memberProfileHandle(member) : null;
  const isAdmin = member?.role === "admin";
  const franchises = member?.teams ?? [];

  const sections: ProfileSection[] = [
    {
      id: "overview",
      label: "Overview",
      blurb: "Name, avatar, bio and appearance",
      panel: (
        <div className="acct-overview">
          <div className="acct-id">
            <span className="acct-avatar acct-avatar-xl" aria-hidden>
              {image ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" referrerPolicy="no-referrer" />
              ) : (
                initialsOf(displayName) || "SJ"
              )}
            </span>
            <div>
              <p className="acct-id-name">{displayName}</p>
              <p className="acct-muted">Signed in with Google</p>
              {handle ? (
                <p className="acct-muted">
                  Public page:{" "}
                  <a href={`${fantasyHubUrl}/u/${handle}`}>/u/{handle}</a>
                </p>
              ) : null}
            </div>
          </div>
          <p className="acct-lede">
            One sign-in covers Strictly Jayers www, the fantasy hub, fitness and vibe.
            Edits here show up across all four apps.
          </p>
          <ProfileUsernameForm
            initialUsername={member?.display_name ?? null}
            googleName={actor.name}
          />
          <ProfileAvatarForm initialUrl={member?.avatar_url ?? null} />
          <ProfileBioForm initialBio={member?.bio ?? null} />
        </div>
      ),
    },
    {
      id: "appearance",
      label: "Appearance",
      blurb: "Accent and colour theme on this browser",
      panel: (
        <div>
          <p className="acct-lede">
            Saved on this browser for all four Strictly Jayers sites — not synced
            across devices.
          </p>
          <AppearanceSettings />
        </div>
      ),
    },
    {
      id: "linked-teams",
      label: "Linked teams",
      blurb: "Fantasy franchises and casino teams",
      panel: (
        <div>
          <h3 className="acct-subhead">Fantasy franchises</h3>
          {franchises.length ? (
            <ul className="acct-franchises">
              {franchises.map((f) => (
                <li key={f.league_id}>
                  <a href={`${fantasyHubUrl}/leagues/${f.league_id}`}>
                    {f.league_name || f.league_id}
                  </a>
                  <span className="acct-muted">
                    {" · "}
                    {f.team_name || `Team #${f.team_id}`}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="acct-muted">
              {isAdmin ? (
                <>
                  No franchise linked yet —{" "}
                  <a href={`${fantasyHubUrl}/admin`}>link one in Admin</a>.
                </>
              ) : (
                "No franchise linked yet. Ask an admin to connect your account to a team."
              )}
            </p>
          )}
          {isAdmin ? (
            <p className="acct-muted">
              <a href={`${fantasyHubUrl}/admin`}>Open Admin</a>
            </p>
          ) : null}
          {casinoEnabled ? (
            <>
              <h3 className="acct-subhead">Casino teams</h3>
              <LinkedTeams />
            </>
          ) : null}
        </div>
      ),
    },
    ...(casinoEnabled
      ? ([
          {
            id: "casino",
            label: "Casino stats",
            blurb: "Chips, streak and rank",
            panel: <CasinoStats />,
          },
        ] satisfies ProfileSection[])
      : []),
    ...(mod
      ? ([
          {
            id: "mods",
            label: "Mods only",
            blurb: "Review team links",
            panel: <ModLinks />,
          },
        ] satisfies ProfileSection[])
      : []),
    {
      id: "sign-out",
      label: "Sign out",
      blurb: "Leave every Strictly Jayers site",
      danger: true,
      panel: (
        <div className="acct-signout-panel">
          <p className="acct-lede">
            This signs you out of www, the fantasy hub, fitness and vibe on this browser.
          </p>
          <SignOutButton />
        </div>
      ),
    },
  ];

  return (
    <main className="acct-page" id="main">
      <header className="acct-page-head">
        <h1>Profile</h1>
      </header>
      <ProfileShell sections={sections} />
    </main>
  );
}
