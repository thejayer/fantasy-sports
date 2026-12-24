import Link from "next/link";

import { auth } from "@/auth";
import { SignOutButton } from "@/components/SignOutDialog";
import { SideProfile } from "@/components/SideProfile";
import { getVibeActor } from "@/lib/session";
import { getVibeSiteConfig } from "@/lib/site";
import { AppSwitcher } from "@/components/AppSwitcher";

type Props = {
  current: "home" | "history" | "settings" | "setup";
  children: React.ReactNode;
};

export async function Chrome({ current, children }: Props) {
  const session = await auth().catch(() => null);
  const actor = await getVibeActor().catch(() => null);
  const profileUser =
    session?.user ??
    (actor
      ? { name: actor.name, email: actor.email, image: actor.image }
      : null);
  const { communitySiteUrl, fantasyHubUrl, fitnessUrl, vibeUrl } =
    getVibeSiteConfig();
  return (
    <div className="shell">
      <a className="skip-link" href="#content">
        Skip to main content
      </a>
      <header className="topbar sj-side">
        <a className="brand brand-mark" href={communitySiteUrl}>
          <span className="sj-mark" aria-hidden="true">
            SJ
          </span>
          <span className="sj-brand-wordmark">Strictly Jayers</span>
        </a>
        <div className="sj-side-group sj-side-group-apps">
          <p className="sj-side-label">Apps</p>
          <AppSwitcher
            current="vibe"
            hubUrl={fantasyHubUrl}
            betsUrl={`${communitySiteUrl}/bets`}
            fitnessUrl={fitnessUrl}
            vibeUrl={vibeUrl}
          />
        </div>
        <div className="sj-side-group sj-side-desktop-only">
          <p className="sj-side-label">Vibe</p>
          <nav className="sj-side-nav" aria-label="App">
            <Link
              className="sj-side-item"
              href="/"
              aria-current={current === "home" ? "page" : undefined}
            >
              Home
            </Link>
            <Link
              className="sj-side-item"
              href="/leaderboard"
              aria-current={current === "history" ? "page" : undefined}
            >
              History
            </Link>
            <Link
              className="sj-side-item"
              href="/settings"
              aria-current={current === "settings" ? "page" : undefined}
            >
              Vibe settings
            </Link>
          </nav>
        </div>
        <div className="sj-side-foot">
          <SideProfile
            profileUrl={`${communitySiteUrl}/profile`}
            initialUser={profileUser}
          />
          <SignOutButton
            action="/api/auth/signout-all"
            className="sj-side-signout"
          />
        </div>
      </header>
      <div id="content">{children}</div>
      <nav className="bottom-nav" aria-label="App sections">
        <Link href="/" aria-current={current === "home" ? "page" : undefined}>
          Home
        </Link>
        <Link
          href="/leaderboard"
          aria-current={current === "history" ? "page" : undefined}
        >
          History
        </Link>
        <Link
          href="/settings"
          aria-current={current === "settings" ? "page" : undefined}
        >
          Vibe settings
        </Link>
      </nav>
    </div>
  );
}
