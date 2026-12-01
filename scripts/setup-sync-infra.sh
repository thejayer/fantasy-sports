#!/usr/bin/env bash
# One-time infrastructure for durable Strictly Jayers data:
#   - a Cloud Storage bucket for league snapshots (+ hub golf/members)
#   - IAM so the sync job and hub can write that bucket
#   - a Cloud Scheduler trigger for the sync Cloud Run Job
#   - optional …-sj-hub bucket (reserved; dual FUSE mount is disabled on hub)
#
# Run in Cloud Shell:
#   GCP_PROJECT=<GCP_PROJECT_ID> ./scripts/setup-sync-infra.sh
# Real project id: GitHub repo secret GCP_PROJECT_ID (Austin).
#
# Deploy the job itself with the "deploy sync job" GitHub Action.

set -euo pipefail

: "${GCP_PROJECT:?set GCP_PROJECT}"
PROJECT="${GCP_PROJECT}"
REGION="${GCP_REGION:-us-central1}"
BUCKET="${SJ_BUCKET:-${PROJECT}-sj-data}"
HUB_BUCKET="${SJ_HUB_BUCKET:-${PROJECT}-sj-hub}"
JOB="${SJ_JOB:-sj-sync}"
# Daily 6:00 America/Chicago (matches live sj-sync-trigger). Override with SJ_SCHEDULE.
SCHEDULE="${SJ_SCHEDULE:-0 6 * * *}"
TIME_ZONE="${SJ_TIMEZONE:-America/Chicago}"
SCHEDULER_JOB="${SJ_SCHEDULER_JOB:-sj-sync-trigger}"

echo "Project:     ${PROJECT}"
echo "Region:      ${REGION}"
echo "ESPN bucket: gs://${BUCKET}"
echo "Hub bucket:  gs://${HUB_BUCKET}"
echo "Schedule:    ${SCHEDULE} (${TIME_ZONE})"
echo

gcloud config set project "${PROJECT}" >/dev/null

gcloud services enable \
  run.googleapis.com \
  storage.googleapis.com \
  cloudscheduler.googleapis.com \
  secretmanager.googleapis.com \
  bigquery.googleapis.com \
  --project="${PROJECT}"

PROJECT_NUMBER="$(gcloud projects describe "${PROJECT}" --format='value(projectNumber)')"
RUNTIME_SA="${CLOUD_RUN_SA:-${PROJECT_NUMBER}-compute@developer.gserviceaccount.com}"

# --- Buckets ----------------------------------------------------------------
# Shared store: sj-sync writes ESPN snapshots; hub mounts the same bucket RW
# for golf / members / auction (dual FUSE failed Cloud Run PORT probes).
if gcloud storage buckets describe "gs://${BUCKET}" --project="${PROJECT}" >/dev/null 2>&1; then
  echo "ESPN/hub bucket already exists"
else
  gcloud storage buckets create "gs://${BUCKET}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --uniform-bucket-level-access
  echo "created gs://${BUCKET}"
fi

# Optional reserved bucket (not mounted by deploy-hub; kept for future split).
if gcloud storage buckets describe "gs://${HUB_BUCKET}" --project="${PROJECT}" >/dev/null 2>&1; then
  echo "reserved hub bucket already exists (not mounted by deploy-hub)"
else
  gcloud storage buckets create "gs://${HUB_BUCKET}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --uniform-bucket-level-access
  echo "created gs://${HUB_BUCKET} (reserved; not mounted by deploy-hub)"
fi

# By default both run as the project's compute SA.
# Set SJ_SYNC_SA / SJ_HUB_SA to dedicated accounts to split them properly.
SYNC_SA="${SJ_SYNC_SA:-${RUNTIME_SA}}"
HUB_SA="${SJ_HUB_SA:-${RUNTIME_SA}}"

# objectUser = create/delete/get/list/update on objects. Narrower than
# objectAdmin, which also carries object setIamPolicy.
gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
  --member="serviceAccount:${SYNC_SA}" \
  --role="roles/storage.objectUser" \
  --quiet >/dev/null
echo "granted objectUser (write) on shared bucket to ${SYNC_SA}"

if [[ "${HUB_SA}" != "${SYNC_SA}" ]]; then
  gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" \
    --member="serviceAccount:${HUB_SA}" \
    --role="roles/storage.objectUser" \
    --quiet >/dev/null
  echo "granted objectUser (write) on shared bucket to ${HUB_SA}"
fi

gcloud storage buckets add-iam-policy-binding "gs://${HUB_BUCKET}" \
  --member="serviceAccount:${HUB_SA}" \
  --role="roles/storage.objectUser" \
  --quiet >/dev/null
echo "granted objectUser on reserved hub bucket to ${HUB_SA}"

# --- Scheduler --------------------------------------------------------------
SCHEDULER_SA="${SCHEDULER_SA:-sj-scheduler@${PROJECT}.iam.gserviceaccount.com}"
if ! gcloud iam service-accounts describe "${SCHEDULER_SA}" --project="${PROJECT}" >/dev/null 2>&1; then
  gcloud iam service-accounts create sj-scheduler \
    --project="${PROJECT}" \
    --display-name="Strictly Jayers sync scheduler"
  echo "created ${SCHEDULER_SA}"
fi

gcloud projects add-iam-policy-binding "${PROJECT}" \
  --member="serviceAccount:${SCHEDULER_SA}" \
  --role="roles/run.invoker" \
  --condition=None \
  --quiet >/dev/null
echo "granted run.invoker to ${SCHEDULER_SA}"

RUN_JOB_URI="https://${REGION}-run.googleapis.com/apis/run.googleapis.com/v1/namespaces/${PROJECT}/jobs/${JOB}:run"

if gcloud scheduler jobs describe "${SCHEDULER_JOB}" \
    --project="${PROJECT}" --location="${REGION}" >/dev/null 2>&1; then
  gcloud scheduler jobs update http "${SCHEDULER_JOB}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --schedule="${SCHEDULE}" \
    --time-zone="${TIME_ZONE}" \
    --uri="${RUN_JOB_URI}" \
    --http-method=POST \
    --oauth-service-account-email="${SCHEDULER_SA}"
  echo "updated scheduler ${SCHEDULER_JOB}"
else
  gcloud scheduler jobs create http "${SCHEDULER_JOB}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --schedule="${SCHEDULE}" \
    --time-zone="${TIME_ZONE}" \
    --uri="${RUN_JOB_URI}" \
    --http-method=POST \
    --oauth-service-account-email="${SCHEDULER_SA}"
  echo "created scheduler ${SCHEDULER_JOB}"
fi

# --- Hockey lines + starting goalies (HOCKEY-PORT.md H4) ---------------------
# Goalie confirmations land late afternoon, after the 6:00 sync, so a light
# `sj nhl-lines` run refreshes Daily Faceoff lines + starting goalies only
# (32 NHL roster reads, 32 team pages, 3 goalie pages). Same Cloud Run job,
# different args. SJ_HOCKEY_LINES=0 skips; SJ_HOCKEY_LINES_SCHEDULES is a
# ';'-separated cron list (default 15:00 and 17:30).
if [ "${SJ_HOCKEY_LINES:-1}" != "0" ]; then
  RUN_JOB_V2_URI="https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/jobs/${JOB}:run"
  LINES_BODY='{"overrides":{"containerOverrides":[{"args":["nhl-lines"]}]}}'
  IFS=';' read -r -a LINES_SCHEDULES <<< "${SJ_HOCKEY_LINES_SCHEDULES:-0 15 * * *;30 17 * * *}"
  for LINES_SCHEDULE in "${LINES_SCHEDULES[@]}"; do
    # sj-hockey-lines-1500, sj-hockey-lines-1730, ...
    read -r MINUTE HOUR _ <<< "${LINES_SCHEDULE}"
    LINES_JOB="sj-hockey-lines-$(printf '%02d%02d' "${HOUR}" "${MINUTE}")"
    if gcloud scheduler jobs describe "${LINES_JOB}" \
        --project="${PROJECT}" --location="${REGION}" >/dev/null 2>&1; then
      VERB=update
    else
      VERB=create
    fi
    gcloud scheduler jobs "${VERB}" http "${LINES_JOB}" \
      --project="${PROJECT}" \
      --location="${REGION}" \
      --schedule="${LINES_SCHEDULE}" \
      --time-zone="${TIME_ZONE}" \
      --uri="${RUN_JOB_V2_URI}" \
      --http-method=POST \
      --headers="Content-Type=application/json" \
      --message-body="${LINES_BODY}" \
      --oauth-service-account-email="${SCHEDULER_SA}"
    echo "${VERB}d scheduler ${LINES_JOB} (${LINES_SCHEDULE}, args nhl-lines)"
  done
fi

# --- AI rankings (roadmap 7.16) ---------------------------------------------
# Same Cloud Run job, different args. Sunday morning CFB (after Saturday
# slates), Monday morning fantasy (after Sunday NFL + weekend ESPN sync).
# SJ_AI_RANKINGS=0 skips. Override cron with SJ_AI_RANKINGS_CFB_SCHEDULE /
# SJ_AI_RANKINGS_FANTASY_SCHEDULE.
if [ "${SJ_AI_RANKINGS:-1}" != "0" ]; then
  RUN_JOB_V2_URI="${RUN_JOB_V2_URI:-https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/jobs/${JOB}:run}"
  upsert_rankings_scheduler() {
    local name="$1"
    local schedule="$2"
    local args_json="$3"
    if gcloud scheduler jobs describe "${name}" \
        --project="${PROJECT}" --location="${REGION}" >/dev/null 2>&1; then
      local verb=update
    else
      local verb=create
    fi
    gcloud scheduler jobs "${verb}" http "${name}" \
      --project="${PROJECT}" \
      --location="${REGION}" \
      --schedule="${schedule}" \
      --time-zone="${TIME_ZONE}" \
      --uri="${RUN_JOB_V2_URI}" \
      --http-method=POST \
      --headers="Content-Type=application/json" \
      --message-body="${args_json}" \
      --oauth-service-account-email="${SCHEDULER_SA}"
    echo "${verb}d scheduler ${name} (${schedule})"
  }
  upsert_rankings_scheduler \
    "sj-ai-rankings-cfb" \
    "${SJ_AI_RANKINGS_CFB_SCHEDULE:-0 8 * * 0}" \
    '{"overrides":{"timeout":"3600s","containerOverrides":[{"args":["ai-rankings","--board","cfb"]}]}}'
    upsert_rankings_scheduler \
    "sj-ai-rankings-fantasy" \
    "${SJ_AI_RANKINGS_FANTASY_SCHEDULE:-0 8 * * 1}" \
    '{"overrides":{"containerOverrides":[{"args":["ai-rankings","--board","fantasy"]}]}}'
  for SECRET_NAME in sj-cfbd-api-key sj-rankings-api-key; do
    if gcloud secrets describe "${SECRET_NAME}" --project="${PROJECT}" >/dev/null 2>&1; then
      gcloud secrets add-iam-policy-binding "${SECRET_NAME}" \
        --project="${PROJECT}" \
        --member="serviceAccount:${SYNC_SA}" \
        --role="roles/secretmanager.secretAccessor" \
        --quiet >/dev/null
      echo "granted secretAccessor on ${SECRET_NAME} to ${SYNC_SA}"
    else
      echo "secret ${SECRET_NAME} not created yet — ./scripts/create-hub-secrets.sh then add a version"
    fi
  done
fi

# --- NHL stats warehouse (public NHL API → BigQuery) -------------------------
# Separate Cloud Run job (Dockerfile.nhl-stats), not the hub and not sj-sync.
# Scheduler only — deploy the job with Actions → deploy nhl stats. Dataset
# creation is `nhl-stats ensure` / `--args=ensure` (do not run it from here).
# SJ_NHL_STATS=0 skips. Override cron with SJ_NHL_STATS_SCHEDULE (default
# 10:00 America/Chicago, after west-coast games).
if [ "${SJ_NHL_STATS:-1}" != "0" ]; then
  NHL_STATS_JOB="${SJ_NHL_STATS_JOB:-sj-nhl-stats}"
  NHL_STATS_SCHEDULER="${SJ_NHL_STATS_SCHEDULER_JOB:-sj-nhl-stats-trigger}"
  NHL_STATS_SCHEDULE="${SJ_NHL_STATS_SCHEDULE:-0 10 * * *}"
  NHL_STATS_SA="${SJ_NHL_STATS_SA:-${SYNC_SA}}"
  NHL_STATS_DATASET="${SJ_NHL_STATS_DATASET:-nhl_stats}"
  NHL_STATS_RUN_URI="https://run.googleapis.com/v2/projects/${PROJECT}/locations/${REGION}/jobs/${NHL_STATS_JOB}:run"
  NHL_STATS_BODY='{"overrides":{"containerOverrides":[{"args":["nightly"]}]}}'
  gcloud projects add-iam-policy-binding "${PROJECT}" \
    --member="serviceAccount:${NHL_STATS_SA}" \
    --role="roles/bigquery.jobUser" \
    --condition=None \
    --quiet >/dev/null
  echo "granted bigquery.jobUser (project) to NHL stats job SA"
  if gcloud bigquery datasets describe "${NHL_STATS_DATASET}" \
      --project="${PROJECT}" >/dev/null 2>&1; then
    gcloud bigquery datasets add-iam-policy-binding "${NHL_STATS_DATASET}" \
      --project="${PROJECT}" \
      --member="serviceAccount:${NHL_STATS_SA}" \
      --role="roles/bigquery.dataEditor" \
      --quiet >/dev/null
    echo "granted bigquery.dataEditor on dataset ${NHL_STATS_DATASET} (not project-wide)"
  else
    echo "dataset ${NHL_STATS_DATASET} does not exist yet — after nhl-stats ensure, re-run this script to grant dataset dataEditor"
  fi
  if gcloud scheduler jobs describe "${NHL_STATS_SCHEDULER}" \
      --project="${PROJECT}" --location="${REGION}" >/dev/null 2>&1; then
    NHL_STATS_VERB=update
  else
    NHL_STATS_VERB=create
  fi
  gcloud scheduler jobs "${NHL_STATS_VERB}" http "${NHL_STATS_SCHEDULER}" \
    --project="${PROJECT}" \
    --location="${REGION}" \
    --schedule="${NHL_STATS_SCHEDULE}" \
    --time-zone="${TIME_ZONE}" \
    --uri="${NHL_STATS_RUN_URI}" \
    --http-method=POST \
    --headers="Content-Type=application/json" \
    --message-body="${NHL_STATS_BODY}" \
    --oauth-service-account-email="${SCHEDULER_SA}"
  echo "${NHL_STATS_VERB}d scheduler ${NHL_STATS_SCHEDULER} (${NHL_STATS_SCHEDULE}, args nightly)"
fi

cat <<EOF

================================================================
Infrastructure ready.

Next:
  1. GitHub → Actions → "deploy sync job" → Run workflow
       bucket: ${BUCKET}
  2. GitHub → Actions → "deploy hub" → Run workflow
       bucket: ${BUCKET}              (RW at /app/data/sj — ESPN + golf/members)
       (leave hub_bucket blank — dual FUSE is disabled)
  3. One-time history backfill:
       gcloud run jobs execute ${JOB} --args=backfill \\
         --region=${REGION} --project=${PROJECT}

Hockey lines + starting goalies refresh at 15:00 and 17:30 (${TIME_ZONE}) via
sj-hockey-lines-* (args nhl-lines). Skip with SJ_HOCKEY_LINES=0.

AI rankings (roadmap 7.16):
  sj-ai-rankings-cfb      Sunday 08:00 (${TIME_ZONE})  args ai-rankings --board cfb (3600s override)
  sj-ai-rankings-fantasy  Monday 08:00 (${TIME_ZONE})  args ai-rankings --board fantasy
Skip with SJ_AI_RANKINGS=0. Needs secrets sj-cfbd-api-key (optional; degrades)
and sj-rankings-api-key (xAI / OpenAI-compatible). See HUB.md.

Bet tracker (portal /bets): ./scripts/setup-bets-infra.sh creates
the bets reader SA + sj-bets-trigger (32 9-23/2, ${TIME_ZONE}).

The scheduler runs "${SCHEDULE}" (${TIME_ZONE}). Override with SJ_SCHEDULE
(and optional SJ_TIMEZONE), or:
  gcloud scheduler jobs update http ${SCHEDULER_JOB} \\
    --location=${REGION} --schedule="0 6 * * *" --time-zone=${TIME_ZONE}

NHL stats warehouse (sj-nhl-stats): nightly at 10:00 (${TIME_ZONE}) via
sj-nhl-stats-trigger. Skip with SJ_NHL_STATS=0. Deploy the job with
Actions → deploy nhl stats. Create tables with --args=ensure, then
--args=backfill (resumable). Dataset default nhl_stats (us-central1).
================================================================
EOF
