"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import { CopyButton, CopyField } from "@/components/CopyButton";
import { FileDropzone } from "@/components/FileDropzone";
import {
  buildHealthExportDeepLink,
  HEALTH_EXPORT_CHECKLIST,
  healthExportHeaderValue,
} from "@/lib/health-export-link";
import { parseResponseJson } from "@/lib/parse-response-json";
import type { SetupStep } from "@/lib/setup-step";
import { isValidTimeZone } from "@/lib/timezone";

type WorkoutTab = "hae" | "apple" | "hevy";

type Props = {
  githubLogin: string | null;
  githubConnected: boolean;
  oauthConfigured: boolean;
  tokenPrefix: string | null;
  workoutCount: number;
  bufferMinutes: number;
  timezone: string;
  ingestUrl: string;
  initialStep: SetupStep;
  githubJustConnected: boolean;
  error: string | null;
};

const STEP_LABELS: { n: SetupStep; label: string }[] = [
  { n: 1, label: "Connect GitHub" },
  { n: 2, label: "Link workouts" },
  { n: 3, label: "Ready" },
];

const ERROR_COPY: Record<string, string> = {
  "github-denied":
    "GitHub authorization was cancelled or the session did not match. Try Connect with GitHub again.",
  "github-exchange": "GitHub did not finish connecting. Try again.",
  "github-oauth-unconfigured":
    "GitHub OAuth is not configured on this host. Use a personal access token in Settings, or skip for now.",
};

const REFRESH_RETRY_MSG = "Still waiting — could not refresh yet.";

type MePayload = {
  workouts?: number;
  github?: { login?: string | null; connected?: boolean };
};

export function SetupWizard(props: Props) {
  const router = useRouter();
  const [step, setStep] = useState<SetupStep>(props.initialStep);
  const [tab, setTab] = useState<WorkoutTab>("apple");
  const [token, setToken] = useState<string | null>(null);
  const [tokenPrefix, setTokenPrefix] = useState(props.tokenPrefix);
  const [workouts, setWorkouts] = useState(props.workoutCount);
  const [githubConnected, setGithubConnected] = useState(props.githubConnected);
  const [githubLogin, setGithubLogin] = useState(props.githubLogin);
  const [timezoneOverride, setTimezone] = useState<string | null>(null);
  const [buffer, setBuffer] = useState(props.bufferMinutes || 15);
  const detectedZone = useSyncExternalStore(
    () => () => {},
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || props.timezone,
    () => props.timezone,
  );
  const timezone =
    timezoneOverride ??
    (isValidTimeZone(detectedZone) ? detectedZone : props.timezone);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [finishing, setFinishing] = useState(false);

  const clearRefreshRetry = useCallback(() => {
    setStatus((s) => (s === REFRESH_RETRY_MSG ? null : s));
  }, []);

  const go = useCallback(
    (next: SetupStep) => {
      clearRefreshRetry();
      setStep(next);
      router.replace(`/setup?step=${next}`, { scroll: false });
    },
    [clearRefreshRetry, router],
  );

  const readMe = useCallback(async (): Promise<MePayload | null> => {
    try {
      const res = await fetch("/api/me", { credentials: "same-origin" });
      const { data, error } = await parseResponseJson<MePayload>(res);
      if (error || !data) return null;
      return data;
    } catch {
      return null;
    }
  }, []);

  const applyMe = useCallback(
    (body: MePayload) => {
      clearRefreshRetry();
      if (typeof body.workouts === "number") setWorkouts(body.workouts);
      if (body.github) {
        setGithubConnected(Boolean(body.github.connected || body.github.login));
        if (body.github.login) setGithubLogin(body.github.login);
      }
    },
    [clearRefreshRetry],
  );

  useEffect(() => {
    if (step !== 2 || workouts > 0) return;
    let cancelled = false;
    async function tick() {
      if (document.hidden) return;
      const body = await readMe();
      if (!cancelled && body) applyMe(body);
    }
    const id = window.setInterval(() => void tick(), 4000);
    const onVis = () => {
      if (!document.hidden) void tick();
    };
    document.addEventListener("visibilitychange", onVis);
    void tick();
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [step, workouts, readMe, applyMe]);

  async function rotateToken() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/token", { method: "POST" });
      const { data, error } = await parseResponseJson<{
        token?: string;
        prefix?: string;
        error?: string;
      }>(res);
      if (data?.token) {
        setToken(data.token);
        setTokenPrefix(data.prefix ?? data.token.slice(0, 7));
        setStatus("Token created. Copy it now — it is shown once.");
      } else {
        setStatus(data?.error || error || "Could not create token.");
      }
    } catch {
      setStatus("Could not create token.");
    } finally {
      setBusy(false);
    }
  }

  async function upload(path: string, file: File) {
    setBusy(true);
    setStatus(null);
    try {
      const form = new FormData();
      form.set("file", file);
      const res = await fetch(path, { method: "POST", body: form });
      const { data, error } = await parseResponseJson<{
        added?: number;
        parsed?: number;
        error?: string;
      }>(res);
      if (error || !data) {
        setStatus(data?.error || error || "Upload failed.");
        return;
      }
      const imported = data.added ?? data.parsed ?? 0;
      setStatus(`Imported ${imported} workout${imported === 1 ? "" : "s"}.`);
      const me = await readMe();
      if (me) applyMe(me);
      else if (imported > 0) setWorkouts((n) => n + imported);
    } catch {
      setStatus("Upload failed.");
    } finally {
      setBusy(false);
    }
  }

  async function checkNow() {
    const body = await readMe();
    if (body) {
      applyMe(body);
      return;
    }
    setStatus(REFRESH_RETRY_MSG);
  }

  async function finish() {
    if (!isValidTimeZone(timezone)) {
      setStatus("Enter a valid IANA timezone (for example America/Chicago).");
      return;
    }
    setFinishing(true);
    setStatus(null);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          buffer_minutes: buffer,
          timezone,
        }),
      });
      if (!res.ok) {
        setStatus("Could not save settings.");
        return;
      }
      if (githubConnected) {
        await fetch("/api/github/sync", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ force: true }),
        }).catch(() => null);
      }
      router.push("/");
      router.refresh();
    } finally {
      setFinishing(false);
    }
  }

  const deepLink = useMemo(() => {
    if (!token) return null;
    return buildHealthExportDeepLink({ ingestUrl: props.ingestUrl, token });
  }, [token, props.ingestUrl]);

  const headerValue = token
    ? healthExportHeaderValue(token)
    : tokenPrefix
      ? `Bearer ${tokenPrefix}…`
      : "Bearer <token>";
  const headerMasked = !token;
  const errorText = props.error ? ERROR_COPY[props.error] || null : null;

  return (
    <div className="setup-wizard">
      <ol className="setup-progress" aria-label="Setup steps">
        {STEP_LABELS.map((item) => (
          <li key={item.n}>
            <button
              type="button"
              className={`setup-progress-btn${step === item.n ? " is-current" : ""}${item.n < step ? " is-done" : ""}`}
              aria-current={step === item.n ? "step" : undefined}
              onClick={() => go(item.n)}
            >
              <span className="setup-progress-num">{item.n}</span>
              <span className="setup-progress-label">{item.label}</span>
            </button>
          </li>
        ))}
      </ol>

      {errorText ? (
        <p className="setup-error" role="alert">
          {errorText}
        </p>
      ) : null}
      {status ? <p className="lede">{status}</p> : null}

      {step === 1 ? (
        <section className="setup-connect-card" aria-labelledby="setup-github-title">
          <div className="setup-connect-main">
            <p className="kicker">Step 1</p>
            <h2 id="setup-github-title">Connect GitHub</h2>
            {githubConnected && githubLogin ? (
              <p className="lede">
                Connected as <strong>@{githubLogin}</strong>
                {props.githubJustConnected ? " — ready." : "."}
              </p>
            ) : (
              <p className="lede">
                One click authorizes read access so Vibe can overlap commits
                with your workouts.
              </p>
            )}
            {githubConnected ? null : props.oauthConfigured ? (
              <a className="btn btn-accent" href="/api/github/connect?returnTo=/setup">
                Connect with GitHub
              </a>
            ) : (
              <p className="muted">
                GitHub OAuth is not configured on this host. Use a personal
                access token in Settings, or skip for now.
              </p>
            )}
            <div className="setup-actions">
              <button
                className="btn btn-accent"
                type="button"
                disabled={!githubConnected}
                onClick={() => go(2)}
              >
                Continue
              </button>
              <button className="btn" type="button" onClick={() => go(2)}>
                Skip for now
              </button>
            </div>
            <p>
              <Link className="btn-quiet" href="/settings#github">
                Prefer a personal access token?
              </Link>
            </p>
          </div>
          <div className="setup-connect-side">
            <span
              className={`setup-chip${githubConnected ? " is-ready" : " is-wait"}`}
            >
              {githubConnected ? "Ready" : "Needs GitHub"}
            </span>
            <p className="muted">
              Returning from GitHub lands back here on step 2.
            </p>
          </div>
        </section>
      ) : null}

      {step === 2 ? (
        <section className="setup-connect-card" aria-labelledby="setup-workouts-title">
          <div className="setup-connect-main">
            <p className="kicker">Step 2</p>
            <h2 id="setup-workouts-title">Link workouts</h2>
            <div className="sj-tabs-underline setup-tabs" role="tablist" aria-label="Workout source">
              <button
                type="button"
                role="tab"
                aria-selected={tab === "apple"}
                className={tab === "apple" ? "is-active" : undefined}
                onClick={() => setTab("apple")}
              >
                Apple Health file
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "hevy"}
                className={tab === "hevy" ? "is-active" : undefined}
                onClick={() => setTab("hevy")}
              >
                Hevy CSV
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === "hae"}
                className={tab === "hae" ? "is-active" : undefined}
                onClick={() => setTab("hae")}
              >
                Health Auto Export (paid)
              </button>
            </div>

            {tab === "apple" ? (
              <div className="setup-tab-panel" role="tabpanel">
                <p className="lede">
                  Free, built into iPhone: open the Health app → tap your
                  profile photo → Export All Health Data, then upload
                  export.zip.
                </p>
                <FileDropzone
                  accept=".xml,.zip,application/zip,text/xml"
                  label="Choose Apple Health file"
                  hint="export.zip or export.xml from Apple Health."
                  busy={busy}
                  onFile={(file) => void upload("/api/upload/health", file)}
                />
              </div>
            ) : null}

            {tab === "hevy" ? (
              <div className="setup-tab-panel" role="tabpanel">
                <FileDropzone
                  accept=".csv,text/csv"
                  label="Choose Hevy CSV"
                  hint="Expected columns: start, end, type."
                  busy={busy}
                  onFile={(file) => void upload("/api/upload/hevy", file)}
                />
              </div>
            ) : null}

            {tab === "hae" ? (
              <div className="setup-tab-panel" role="tabpanel">
                <p className="lede">
                  Health Auto Export is an optional paid third-party app by
                  Lybron Sobers for automatic REST syncing — not required to
                  use Vibe Split. Create a token, then open Health Auto Export
                  with the automation pre-filled. Install{" "}
                  <a
                    className="setup-hae-store"
                    href="https://apps.apple.com/us/app/health-auto-export-json-csv/id1115567069"
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Health Auto Export - JSON+CSV
                  </a>{" "}
                  — not the look-alike HealthExport: AI Workout Data app.
                </p>
                <button
                  className="btn btn-accent"
                  type="button"
                  disabled={busy}
                  onClick={() => void rotateToken()}
                >
                  {tokenPrefix ? "Rotate token" : "Create token"}
                </button>
                {token && deepLink ? (
                  <div className="setup-hae-live">
                    <div className="setup-hae-actions">
                      <a className="btn btn-accent" href={deepLink}>
                        Open in Health Auto Export
                      </a>
                      <CopyButton
                        value={deepLink}
                        label="setup link"
                        idleText="Copy setup link"
                      />
                    </div>
                    <p className="setup-hae-fallback">
                      If tapping does nothing (common in Chrome or in-app
                      browsers on iPhone), copy the setup link and paste it
                      into Safari&apos;s address bar (or Apple Shortcuts → Open
                      URLs), or copy the three fields below into a REST API
                      automation manually.
                    </p>
                    <p className="muted">
                      This link carries the one-time token. Review the
                      automation in the app, enable it, then run Manual Export
                      once to backfill.
                    </p>
                  </div>
                ) : null}
                <div className="setup-copy-stack">
                  <CopyField
                    label="Endpoint URL"
                    name="endpoint URL"
                    value={props.ingestUrl}
                  />
                  <CopyField
                    label="Header key"
                    name="header key"
                    value="Authorization"
                  />
                  <CopyField
                    label="Header value"
                    name="header value"
                    value={headerValue}
                    masked={headerMasked}
                  />
                </div>
                <ul className="setup-check" aria-label="Health Auto Export settings">
                  {HEALTH_EXPORT_CHECKLIST.map((row) => (
                    <li key={row.label}>
                      <span>{row.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div className="setup-actions">
              <button
                className="btn btn-accent"
                type="button"
                disabled={workouts <= 0}
                onClick={() => go(3)}
              >
                Continue
              </button>
              <button className="btn" type="button" onClick={() => go(3)}>
                Skip for now
              </button>
            </div>
          </div>
          <div className="setup-connect-side">
            <p
              className={`setup-status${workouts > 0 ? " is-ready" : " is-wait"}`}
              role="status"
            >
              {workouts > 0
                ? `Got it — ${workouts} workout${workouts === 1 ? "" : "s"} synced`
                : "Waiting for your first workout…"}
            </p>
            <button
              className="btn"
              type="button"
              onClick={() => void checkNow()}
            >
              Check now
            </button>
          </div>
        </section>
      ) : null}

      {step === 3 ? (
        <section className="setup-connect-card" aria-labelledby="setup-ready-title">
          <div className="setup-connect-main">
            <p className="kicker">Step 3</p>
            <h2 id="setup-ready-title">Ready</h2>
            <p className="lede">
              Timezone is detected from this browser. Edit if you lift in
              another zone.
            </p>
            <form
              className="form-grid"
              onSubmit={(event) => {
                event.preventDefault();
                void finish();
              }}
            >
              <label>
                Timezone
                <input
                  name="timezone"
                  value={timezone}
                  onChange={(event) => setTimezone(event.target.value)}
                  list="setup-tz-list"
                  autoComplete="off"
                />
                <datalist id="setup-tz-list">
                  <option value="America/Chicago" />
                  <option value="America/New_York" />
                  <option value="America/Denver" />
                  <option value="America/Los_Angeles" />
                  <option value="America/Phoenix" />
                  <option value="UTC" />
                </datalist>
              </label>
              <label>
                Buffer minutes (0–60)
                <input
                  name="buffer_minutes"
                  type="number"
                  min={0}
                  max={60}
                  value={buffer}
                  onChange={(event) => setBuffer(Number(event.target.value))}
                />
              </label>
              <dl className="setup-summary">
                <div>
                  <dt>GitHub</dt>
                  <dd>{githubLogin ? `@${githubLogin}` : "Not connected"}</dd>
                </div>
                <div>
                  <dt>Workouts</dt>
                  <dd>{workouts}</dd>
                </div>
                <div>
                  <dt>Timezone</dt>
                  <dd>{timezone}</dd>
                </div>
              </dl>
              <button className="btn btn-accent" type="submit" disabled={finishing}>
                {githubConnected ? "Sync & go to Home" : "Save & finish"}
              </button>
            </form>
          </div>
        </section>
      ) : null}
    </div>
  );
}
