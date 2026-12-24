import Link from "next/link";
import { redirect } from "next/navigation";

import { Chrome } from "@/components/Chrome";
import { CopyField } from "@/components/CopyButton";
import { SettingsForms } from "@/components/SettingsForms";
import {
  HEALTH_EXPORT_CHECKLIST,
  healthIngestUrl,
} from "@/lib/health-export-link";
import { loadVibe } from "@/lib/load";
import { getVibeSiteConfig } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const loaded = await loadVibe();
  if (!loaded) redirect("/login");
  const { document } = loaded;
  const { siteUrl } = getVibeSiteConfig();
  const ingestUrl = healthIngestUrl(siteUrl);

  return (
    <Chrome current="settings">
      <main className="page">
        <p className="kicker">Vibe settings</p>
        <h1>Hooks and knobs</h1>
        <p className="lede">
          Each member links their own Health Auto Export token and GitHub.
          Tokens are hashed. GitHub tokens are encrypted at rest.
        </p>
        <section className="get-started-card" aria-labelledby="rerun-setup-title">
          <p className="kicker">Guided setup</p>
          <h2 id="rerun-setup-title">Walk through GitHub and workouts again</h2>
          <p className="lede">
            Token, Health Auto Export, file upload, and timezone in three
            steps.
          </p>
          <Link className="btn" href="/setup">
            Re-run guided setup
          </Link>
        </section>
        <SettingsForms
          bufferMinutes={document.settings.buffer_minutes}
          timezone={document.settings.timezone}
          tokenPrefix={document.ingest.token_prefix}
          githubLogin={document.github.login}
          githubKind={document.github.token_kind}
          lastSync={document.github.last_sync_at}
          lastError={document.github.last_sync_error}
          oauthConfigured={Boolean(process.env.GITHUB_CLIENT_ID)}
        />
        <section className="help" id="hae-help">
          <h2>Health Auto Export setup</h2>
          <p>
            On iPhone, Health Auto Export → Automations → new REST API
            automation. Or use{" "}
            <Link className="btn-quiet" href="/setup?step=2">
              guided setup step 2
            </Link>{" "}
            for a one-tap deep link.
          </p>
          <div className="setup-copy-stack">
            <CopyField label="Endpoint URL" name="endpoint URL" value={ingestUrl} />
            <CopyField label="Header key" name="header key" value="Authorization" />
            <CopyField
              label="Header value"
              name="header value"
              value="Bearer <your ingest token>"
              masked
            />
          </div>
          <ul className="setup-check" aria-label="Health Auto Export settings">
            <li>
              <span>REST API</span>
            </li>
            {HEALTH_EXPORT_CHECKLIST.map((row) => (
              <li key={row.label}>
                <span>{row.label}</span>
              </li>
            ))}
          </ul>
          <p className="muted">
            The app sets Content-Type. You can also send{" "}
            <code>X-Vibe-Token</code> or <code>api-key</code>. Manual Export a
            date range after the first save to backfill.
          </p>
        </section>
        <section className="help">
          <h2>Vibe Score</h2>
          <p>
            commits×1 + PRs opened×2 + PRs merged×3 + reviews×1 + comments×0.5
            + overlapping agent minutes×0.1. Lines added/removed show on the
            workout when GitHub returns them and do not change the score.
          </p>
        </section>
      </main>
    </Chrome>
  );
}
