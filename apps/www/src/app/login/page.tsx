import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { signIn } from "@/auth";
import { GoogleSignInButton } from "@/components/GoogleSignInButton";
import { RequestAccessForm } from "@/components/RequestAccessForm";
import { safeCallbackUrl } from "@/lib/safe-redirect";
import { getBetsActor } from "@/lib/session";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Sign in",
  robots: { index: false, follow: false },
};

type Props = {
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
};

const rooms = [
  {
    name: "Fantasy",
    sub: "Live boards, waivers, draft night",
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <ellipse
          cx="12"
          cy="12"
          rx="9"
          ry="5.4"
          transform="rotate(-28 12 12)"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
        />
        <path
          d="M10.2 11.2h3.6M11.2 9.7l1.6 3M12.8 9.7l-1.6 3"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.15"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: "Fitness",
    sub: "Training log, local-first",
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <path
          d="M7 12h10M5.2 9.2v5.6M18.8 9.2v5.6M3.8 10.4v3.2M20.2 10.4v3.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
        />
      </svg>
    ),
  },
  {
    name: "Vibe",
    sub: "Health pulse, coded in motion",
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <path
          d="M3 12h4l2-5 4 10 2-5h6"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
  {
    name: "Bets",
    sub: "Slips, parlays, members only",
    icon: (
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden>
        <path
          d="M6 7.5h12v9H6zM9 7.5v9M15 7.5v9"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
        />
      </svg>
    ),
  },
] as const;

export default async function LoginPage({ searchParams }: Props) {
  const { callbackUrl: requestedCallbackUrl, error } = await searchParams;
  const callbackUrl = safeCallbackUrl(requestedCallbackUrl);
  const actor = await getBetsActor();

  if (actor) {
    redirect(callbackUrl);
  }

  return (
    <main className="login-page">
      <div className="login-shell">
        <aside className="login-aside">
          <div className="login-aside-brand">
            <p className="login-aside-mark">SJ</p>
            <span className="login-aside-wordmark">Strictly Jayers</span>
          </div>
          <div className="login-aside-main">
            <div>
              <p className="login-aside-kicker">Members club</p>
              <h2 className="login-aside-headline">
                Same crew.
                <br />
                Every <em>room</em>.
              </h2>
            </div>
            <ul className="login-rooms">
              {rooms.map((room) => (
                <li key={room.name}>
                  <span className="login-room-icon">{room.icon}</span>
                  <span>
                    <span className="login-room-name">{room.name}</span>
                    <span className="login-room-sub">{room.sub}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <div className="login-panel">
          <div className="login-panel-inner">
            <h1>Sign in to Strictly Jayers</h1>
            <p className="login-copy">
              Members only. Use your approved Google account.
            </p>
            {error ? (
              <p className="login-error">
                Sign-in was denied. Use an allowlisted Strictly Jayers Google
                account.
              </p>
            ) : null}
            <form
              action={async () => {
                "use server";
                await signIn("google", { redirectTo: callbackUrl });
              }}
            >
              <GoogleSignInButton />
            </form>
            <div className="login-or" role="separator">
              or
            </div>
            <div className="login-secondary">
              <RequestAccessForm />
            </div>
          </div>
        </div>
        <p className="login-maker">
          <span className="login-maker-eyebrow">A product of</span>
          {/* eslint-disable-next-line @next/next/no-img-element -- exact public path allowlisted in www-gate */}
          <img
            className="login-maker-mark"
            src="/jayer-technologies-logo.png"
            alt="Jayer Technologies"
            width={176}
            height={51}
          />
        </p>
      </div>
    </main>
  );
}
