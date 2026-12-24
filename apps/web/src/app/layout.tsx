import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { auth } from "@/auth";
import { SignOutButton } from "@/components/SignOutDialog";
import { ACCENT_INIT_SCRIPT } from "@/components/AccentPicker";
import { MemberAvatar } from "@/components/MemberAvatar";
import { MobileNav } from "@/components/MobileNav";
import { THEME_INIT_SCRIPT } from "@/components/ThemeToggle";
import {
  canAccessAdmin,
  parseAllowedEmailsEnv,
} from "@/lib/hub-members";
import { readHubMembers } from "@/lib/hub-members-store";
import { getHubSiteConfig } from "@/lib/site";
import { AppSwitcher } from "@/components/AppSwitcher";
import { SideNav } from "@/components/SideNav";
import { devBypassEnabled } from "@/lib/session";
import { getViewer } from "@/lib/viewer";
import "./globals.css";
import "../sj-ui/index.css";

/** Self-hosted so Docker/CI builds do not fetch Google Fonts at compile time. */
const archivo = localFont({
  src: [
    {
      path: "../fonts/Archivo-latin-400.woff2",
      weight: "400",
      style: "normal",
    },
    {
      path: "../fonts/Archivo-latin-600.woff2",
      weight: "600",
      style: "normal",
    },
    {
      path: "../fonts/Archivo-latin-800.woff2",
      weight: "800",
      style: "normal",
    },
  ],
  variable: "--font-archivo",
  display: "swap",
});

const siteDescription = "Fantasy leagues and member hub for Strictly Jayers.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.AUTH_URL?.replace(/\/$/, "") || "http://localhost:3000",
  ),
  title: {
    default: "Strictly Jayers",
    template: "%s · Strictly Jayers",
  },
  description: siteDescription,
  applicationName: "Strictly Jayers",
  openGraph: {
    title: "Strictly Jayers",
    description: siteDescription,
    siteName: "Strictly Jayers",
    type: "website",
    locale: "en_US",
  },
  twitter: {
    card: "summary_large_image",
    title: "Strictly Jayers",
    description: siteDescription,
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const bypass = devBypassEnabled();
  const session = bypass ? null : await auth();
  let showAdmin = bypass;
  let membersFile = null as Awaited<ReturnType<typeof readHubMembers>> | null;
  if (!showAdmin && session?.user?.email) {
    try {
      membersFile = await readHubMembers();
      showAdmin = canAccessAdmin(session.user.email, membersFile, {
        envAllowlist: parseAllowedEmailsEnv(process.env.ALLOWED_EMAILS),
        adminEmailsEnv: parseAllowedEmailsEnv(process.env.ADMIN_EMAILS),
      });
    } catch {
      showAdmin = false;
    }
  }

  // Viewer = hub_members display_name / avatar override (what www /profile
  // settings saves), falling back to the Google session.
  const viewer = await getViewer().catch(() => null);
  const rawLabel = viewer?.name || session?.user?.name || (bypass ? "Profile" : null);
  const profileLabel =
    rawLabel && !String(rawLabel).includes("@")
      ? rawLabel
      : session?.user || bypass
        ? "Profile"
        : null;
  const profileImage =
    viewer?.imageUrl || session?.user?.image?.trim() || null;
  const { communitySiteUrl, fitnessUrl, vibeUrl, siteUrl } = getHubSiteConfig();
  const communityUrl = communitySiteUrl;

  return (
    <html lang="en" className={archivo.variable} suppressHydrationWarning>
      <head>
        {/* Applies a saved theme override before first paint (roadmap 7.10). */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: ACCENT_INIT_SCRIPT }} />
        <link
          rel="manifest"
          href="/manifest.webmanifest"
          crossOrigin="use-credentials"
        />
      </head>
      <body className={archivo.className}>
        <div className="atmosphere" aria-hidden />
        <div className="shell">
          <a className="skip-link" href="#content">
            Skip to main content
          </a>
          <header className="site-header sj-side">
            <a href={communityUrl} className="brand-mark">
              <span className="sj-mark" aria-hidden="true">
                SJ
              </span>
              <span className="sj-brand-wordmark">Strictly Jayers</span>
            </a>
            <div className="sj-side-group sj-side-group-apps">
              <p className="sj-side-label">Apps</p>
              <AppSwitcher
                current="hub"
                hubUrl={siteUrl}
                betsUrl={`${communityUrl}/bets`}
                fitnessUrl={fitnessUrl}
                vibeUrl={vibeUrl}
              />
            </div>
            <SideNav
              label="Fantasy"
              className="sj-side-desktop-only"
              items={[
                { label: "Home", href: "/" },
                { label: "Leagues", href: "/leagues", match: ["/league"] },
                { label: "Rankings", href: "/rankings" },
                { label: "Community", href: communityUrl, external: true },
                ...(showAdmin ? [{ label: "Admin", href: "/admin" }] : []),
              ]}
            />
            <div className="sj-side-foot">
              {profileLabel ? (
                <Link
                  href={`${communityUrl}/profile`}
                  className="sj-side-item sj-side-profile"
                  title="Profile"
                >
                  <MemberAvatar
                    name={profileLabel}
                    imageUrl={profileImage}
                    size="sm"
                  />
                  <span className="sj-side-profile-label">{profileLabel}</span>
                </Link>
              ) : null}
              {session?.user || bypass ? (
                <SignOutButton
                  action="/api/auth/signout-all"
                  className="sj-side-signout"
                />
              ) : null}
            </div>
          </header>
          <div id="content">{children}</div>
        </div>
        <MobileNav
          showAdmin={showAdmin}
          communityUrl={communityUrl}
        />
      </body>
    </html>
  );
}
