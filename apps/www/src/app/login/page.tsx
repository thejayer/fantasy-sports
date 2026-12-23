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
        <aside className="login-aside" aria-hidden>
          <p className="login-aside-kicker">Strictly Jayers</p>
          <p className="login-aside-mark">SJ</p>
          <p className="login-aside-copy">One Google account. Every room.</p>
        </aside>
        <div className="login-panel">
          <h1>Sign in</h1>
          <p className="login-copy">
            Continue with the Strictly Jayers Google allowlist.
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
          <div className="login-secondary">
            <RequestAccessForm />
          </div>
        </div>
      </div>
    </main>
  );
}
