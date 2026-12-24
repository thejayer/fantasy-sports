import { redirect } from "next/navigation";

import { Chrome } from "@/components/Chrome";
import { SetupWizard } from "@/components/SetupWizard";
import { healthIngestUrl } from "@/lib/health-export-link";
import { loadVibe } from "@/lib/load";
import { resolveSetupStep } from "@/lib/setup-step";
import { getVibeSiteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

type Props = {
  searchParams: Promise<{
    step?: string;
    github?: string;
    error?: string;
  }>;
};

export default async function SetupPage({ searchParams }: Props) {
  const loaded = await loadVibe();
  if (!loaded) redirect("/login");
  const params = await searchParams;
  const { document } = loaded;
  const githubConnected = Boolean(
    document.github.access_token_enc || document.github.login,
  );
  const { siteUrl } = getVibeSiteConfig();
  const initialStep = resolveSetupStep({
    githubConnected,
    workoutCount: document.workouts.length,
    stepParam: params.step,
  });

  return (
    <Chrome current="setup">
      <main className="page">
        <p className="kicker">Guided setup</p>
        <h1>Get Vibe Split live</h1>
        <p className="lede">
          Connect GitHub, send a workout, then set your timezone. You can skip
          a step and come back.
        </p>
        <SetupWizard
          githubLogin={document.github.login}
          githubConnected={githubConnected}
          oauthConfigured={Boolean(process.env.GITHUB_CLIENT_ID)}
          tokenPrefix={document.ingest.token_prefix}
          workoutCount={document.workouts.length}
          bufferMinutes={document.settings.buffer_minutes}
          timezone={document.settings.timezone}
          ingestUrl={healthIngestUrl(siteUrl)}
          initialStep={initialStep}
          githubJustConnected={params.github === "connected"}
          error={params.error ?? null}
        />
      </main>
    </Chrome>
  );
}
