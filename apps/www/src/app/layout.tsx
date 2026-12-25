import Link from "next/link";
import { headers } from "next/headers";

import { ACCENT_INIT_SCRIPT } from "@/components/AccentPicker";
import { SignOutButton } from "@/components/SignOutButton";
import { SHARED_THEME_INIT_SCRIPT } from "@/components/SideProfile";
import { initialsOf, safeAvatar } from "@/lib/account-menu";
import { portalCopy } from "@/lib/content";
import { requireBetsActor } from "@/lib/session";
import {
  AUTH_SURFACE_HEADER,
  PATHNAME_HEADER,
  isAuthSurfacePath,
} from "@/lib/www-gate";
import { getSiteConfig } from "@/lib/site";
import { AppSwitcher } from "@/components/AppSwitcher";
import { MobileNav } from "@/components/MobileNav";
import { SideNav } from "@/components/SideNav";
import localFont from "next/font/local";
import type { Metadata } from "next";
import "./globals.css";
import "./account.css";
import "../sj-ui/index.css";
/* After sj-ui so the split login wins the cascade (sj-ui hides .login-aside). */
import "./login.css";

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

export function generateMetadata(): Metadata {
  const { siteUrl } = getSiteConfig();
  const siteDescription = portalCopy.metaDescription;
  return {
    metadataBase: new URL(siteUrl),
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
      url: siteUrl,
    },
    twitter: {
      card: "summary_large_image",
      title: "Strictly Jayers",
      description: siteDescription,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const incoming = await headers();
  const authSurface =
    incoming.get(AUTH_SURFACE_HEADER) === "1" &&
    isAuthSurfacePath(incoming.get(PATHNAME_HEADER) ?? "");
  const actor = authSurface ? null : await requireBetsActor();

  const {
    fantasyHubUrl,
    fitnessUrl,
    vibeUrl,
    siteUrl,
    discordInviteUrl,
    casinoEnabled,
  } = getSiteConfig();
  const profileLabel = actor
    ? actor.name?.trim() || actor.email.split("@")[0] || "Profile"
    : "Profile";
  const profileImage = actor ? safeAvatar(actor.image) : null;

  return (
    <html lang="en" className={archivo.variable}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: ACCENT_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: SHARED_THEME_INIT_SCRIPT }} />
      </head>
      <body className={archivo.className}>
        {authSurface ? (
          children
        ) : (
        <div className="shell">
          <a className="skip-link" href="#content">
            Skip to main content
          </a>
          <header className="site-header sj-side">
            <Link href="/" className="brand-mark">
              <span className="sj-mark" aria-hidden="true">
                SJ
              </span>
              <span className="sj-brand-wordmark">Strictly Jayers</span>
            </Link>
            <div className="sj-side-group sj-side-group-apps">
              <p className="sj-side-label">Apps</p>
              <AppSwitcher
                hubUrl={fantasyHubUrl}
                betsUrl={`${siteUrl}/bets`}
                fitnessUrl={fitnessUrl}
                vibeUrl={vibeUrl}
              />
            </div>
            <SideNav
              label="Strictly Jayers"
              className="sj-side-desktop-only"
              items={[
                { label: "Home", href: "/" },
                { label: "Places", href: "/#destinations", external: true },
                { label: "AI News", href: "/ai" },
                { label: "People", href: "/people" },
                { label: "Watch", href: "/watch" },
                { label: "Palworld", href: "/palworld" },
                ...(casinoEnabled
                  ? [{ label: "Casino", href: "/casino", anchor: true }]
                  : []),
                ...(discordInviteUrl
                  ? [{ label: "Discord", href: discordInviteUrl, external: true }]
                  : []),
              ]}
            />
            <div className="sj-side-foot">
              <a className="sj-side-item sj-side-profile" href="/profile" title="Profile">
                <span className="sj-side-avatar" aria-hidden>
                  {profileImage ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={profileImage} alt="" width={24} height={24} referrerPolicy="no-referrer" />
                  ) : (
                    initialsOf(profileLabel) || "SJ"
                  )}
                </span>
                <span className="sj-side-profile-label">{profileLabel}</span>
              </a>
              <SignOutButton className="sj-side-signout" />
            </div>
          </header>
          <div id="content">{children}</div>
          <MobileNav
            items={[
              { label: "Home", href: "/" },
              { label: "AI", href: "/ai" },
              { label: "People", href: "/people" },
              { label: "Watch", href: "/watch" },
              { label: "Palworld", href: "/palworld" },
              ...(casinoEnabled
                ? [{ label: "Casino", href: "/casino", anchor: true }]
                : []),
            ]}
          />
        </div>
        )}
      </body>
    </html>
  );
}
