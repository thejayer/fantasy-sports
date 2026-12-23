"use client";

import { usePathname } from "next/navigation";

type AppId = "portal" | "bets" | "fitness" | "vibe";

export type AppSwitcherProps = {
  current?: AppId;
  /** Unused on www — Hub lives in the section nav as Fantasy. */
  hubUrl?: string;
  betsUrl: string;
  fitnessUrl: string;
  vibeUrl: string;
};

const APPS: { id: AppId; label: string }[] = [
  { id: "portal", label: "Portal" },
  { id: "bets", label: "Bets" },
  { id: "fitness", label: "Fitness" },
  { id: "vibe", label: "Vibe" },
];

export function AppSwitcher({
  current,
  betsUrl,
  fitnessUrl,
  vibeUrl,
}: AppSwitcherProps) {
  const pathname = usePathname() ?? "/";
  const active: AppId =
    current ??
    (pathname === "/bets" || pathname.startsWith("/bets/") ? "bets" : "portal");
  const href: Record<AppId, string> = {
    portal: "/",
    bets: betsUrl,
    fitness: fitnessUrl,
    vibe: vibeUrl,
  };

  return (
    <nav className="sj-app-switcher" aria-label="Strictly Jayers apps">
      {APPS.map((app) =>
        app.id === active ? (
          <span key={app.id} aria-current="page" className="is-current">
            {app.label}
          </span>
        ) : (
          <a
            key={app.id}
            href={href[app.id]}
            rel={app.id === "portal" ? undefined : "noopener noreferrer"}
          >
            {app.label}
          </a>
        ),
      )}
    </nav>
  );
}
