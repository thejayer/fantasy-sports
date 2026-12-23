# Community portal — `strictlyjayers.com`

The apex site is the **community home**. Fantasy stays on a subdomain.

Visual language is the shared **Modernist** system (`design/modernist/`) —
Archivo, Signal Red accent (`--color-accent`), 0 radius, 2px rules. Both
`apps/www` and `apps/web` vendor a copy under `src/styles/modernist.css`.
Fitness restyles the training-log PWA onto the same tokens (`FITNESS.md`).

| Host | App | Cloud Run | Role |
|---|---|---|---|
| `strictlyjayers.com` (and `www`) | `apps/www` | `sj-www` | Authenticated community front door |
| `fantasy.strictlyjayers.com` | `apps/web` | `sj-hub` | Authenticated member hub |
| `fitness.strictlyjayers.com` | `apps/fitness` | `sj-fitness` | Local-first training log |
| `vibe.strictlyjayers.com` | `apps/vibe` | `sj-vibe` | Coded-while-lifting |

## Why two hosts

- **Shared Auth.js session.** All four apps share the Google client, `AUTH_SECRET`,
  and allowlist. Unified login is `https://strictlyjayers.com/login`. Session
  cookies use `Domain=.strictlyjayers.com` (host-only on localhost and
  `*.vercel.app` previews) so one sign-in covers every host. CSRF (`__Host-`)
  and PKCE stay host-only. Unauthenticated visitors on the apex only reach
  `/login`, `/signed-out`, `/api/health`, `/api/auth/*`, `/api/me`,
  `POST /api/access-request`, and chrome. Product hosts 307 to that login with
  `callbackUrl` set to the original URL. Do not put a service worker on the apex.
- **Snapshot / hub data**: `sj-www` mounts the hub bucket **read-only** so
  `/bets` can read `hub_members.json` and `bets/{bets,parlay_legs,public_warnings,record_splits,tailing_legs,options}.json`. Member pages
  still require a session before they read that mount.
- **Product boundary**: Discord / Palworld / Watch / AI / People live on
  the apex; leagues, tools, and auction rooms live on the hub.

## How visitors reach fantasy

From the portal, every fantasy CTA is an **absolute cross-origin link**:

```
https://fantasy.strictlyjayers.com
```

Configured via `FANTASY_HUB_URL` (default production host). There is no Next.js
rewrite, reverse proxy, or same-origin `/leagues` path on the apex — that would
break Auth.js and couple deploys. The one exception is an **optional**
`/casino` proxy (below), which is off unless `CASINO_URL` is set.

Discord CTA defaults to the crew invite (`lib/site.ts`); override with
`DISCORD_INVITE_URL` on `sj-www` if the code rotates. Palworld is a real
`/palworld` room (join cards + Discord CTA). Optional `PALWORLD_STATUS` is a
public world line only — never put IPs or passwords in env or copy. Optional
`PALWORLD_INFO_URL` adds an extra “more info” link on that page.

**AI News** lives at `/ai` (nav + homepage destination). **Must read** is the
hand-edited `AI_EDITOR_PICKS` desk (`apps/www/src/lib/ai-news.ts`); **Top
stories** is the RSS firehose. X timelines use official embed widgets.

**Watch** lives at `/watch` — featured `youtube-nocookie` player (~2/3) plus a
playlist sidebar (~1/3) with thumbnails and a Playing mark. Embeds the shared
YouTube playlist (`lib/watch.ts` default, override with `YOUTUBE_PLAYLIST_ID`
on `sj-www`). Queue `?v=` stays inside the same playlist. Discord voice / clip
drops stay on the page. Anyone with YouTube edit access can add/remove videos.

**Palworld** lives at `/palworld` — world status + how to join. Passwords stay
in Discord. Home tile links here (Soon only if join copy is marked empty).

**People** lives at `/people` — a bank-style leadership desk (portrait, bio,
Follow on X) of influential accounts (Elon, Jensen Huang, AI lab leads,
NFL/golf). Official `x.com/{handle}` links only. Portraits are committed
under `apps/www/content-images/people/` and served only to allowlisted
members (Wikimedia Commons, credited on each card); missing shots use a
monogram. Edit `INFLUENTIAL_PEOPLE` in `apps/www/src/lib/people.ts`. No X API.

**Fitness** is a sibling host (`FITNESS_URL`, default
`https://fitness.strictlyjayers.com`) — nav More, People, and the home
destination list. Docs: [FITNESS.md](FITNESS.md).

**Bets** lives at `/bets` (nav + home destination). Members-only tracker for
public slips (data-driven bettors), parlay legs, tailing splits, BetMGM public-money
warnings, and posted options fills (`?tab=options`). Same Google allowlist as
Fantasy. Data is `sj bets` (Drive xlsx or native Sheet) →
`bets/{bets,summary,parlay_legs,public_warnings,record_splits,tailing_legs,options}.json`
on the hub bucket. Options stay in `options.json` and never fold into betting
totals. Docs:
[apps/www/README.md](apps/www/README.md) and `./scripts/setup-bets-infra.sh`.

**Casino** is an optional members-only path at `/casino` (nav + home
destination when configured). When `CASINO_URL` is set, `sj-www` proxies
`/casino` and `/casino/*` through a Route Handler
(`apps/www/src/app/casino/[[...path]]`) to the private `sj-casino` Cloud Run
service, calling it with a Google ID token from the portal's runtime service
account. Everything under `/casino/**`, images included, needs the same
Auth.js sign-in as `/bets`: signed-out pages redirect to
`/login?callbackUrl=/casino`, signed-out assets and API calls get `401`.
Unset / empty `CASINO_URL` leaves `/casino` a 404 — no proxy, no nav link.

**Member identity headers (casino chat).** For a signed-in member the proxy
adds these request headers to every upstream call, next to the
`Authorization: Bearer <Google ID token>`:

| Header | Value |
|---|---|
| `x-sj-user-id` | Opaque, stable member id: 24 hex chars. With `CASINO_USER_ID_SALT` set it is `HMAC-SHA256(salt, "sj:" + <input>)`, hex, truncated to 24 chars, where the input is the member's Google account subject (captured at sign-in), else (sessions minted before that was captured) the lowercased email, else the Auth.js `sub`; **without** the salt it falls back to a plain `SHA-256` of the subject, truncated (stable but unkeyed — set the salt in production). Never an email. Omitted if nothing usable is available and there is no salt. Auth.js has no database adapter here, so its own `sub` is a random UUID per sign-in and is not used when anything stable exists. |
| `x-sj-user-alias` | Optional bridge id for profiles that were keyed before sessions carried the Google subject. Sent only when the session has **both** a Google subject and an email and a salt is set: `HMAC-SHA256(salt, "sj:" + <lowercased email>)`, same 24-hex format. Never sent when equal to `x-sj-user-id`, so members on old sessions (whose primary id already is the email hash) get none. The casino uses it once to move the old profile to the new id. Never an email. |
| `x-sj-user-name` | Display name: session `name`, then `username`, then `Player`. Never the email or its local part (such a name is skipped). Trimmed to 40 characters, URI-encoded UTF-8 (`decodeURIComponent` it). |

Every client-supplied `x-sj-*` header (any case) is dropped before the proxy
adds its own, signed in or not, so a browser cannot spoof identity. Trust
comes from the ID token: Cloud Run IAM only lets the `sj-www` runtime service
account invoke `sj-casino`, so only the portal can reach it with these
headers. `sj-casino` must therefore stay private (no `allUsers`).

Chat needs no websockets: `GET /casino/api/chat?since=…` polling and `POST`
JSON bodies stream through unchanged; status codes (including `429`, with
`retry-after`) and JSON bodies pass through. Responses under `/casino/api/*`
keep the upstream `cache-control`, and get `cache-control: no-store` when the
casino sent none.

`CASINO_USER_ID_SALT` is an optional repo secret that `deploy-portal.yml`
sets as a runtime env var on `sj-www` (never printed; empty leaves the
existing value; no commas — generate with `openssl rand -hex 32`). Changing
it changes every member id.
`deploy-portal.yml` sets `CASINO_URL` from the repo secret as a runtime env
var (also a build arg, for the nav link only) and makes no IAM changes; the
operator IAM steps (grant `roles/run.invoker` to the portal runtime account,
then remove `allUsers`) are in
[apps/www/README.md](apps/www/README.md#operator-iam-private-sj-casino).

**Casino team linking (fantasy matchup chips).** Members link their own
fantasy team in each ESPN league on the profile page (`/profile#linked-teams`,
see below; the casino links there); the casino pays chips for that team's matchup wins. The portal's part:
`GET/POST/DELETE /casino/api/links` (the leagues and teams come from
the hub snapshots read through `SJ_HUB_DIR`; a pick is checked against them
before the casino stores it) and `POST /casino/api/links/sync` (reports the
member's own linked teams' decided results to the casino's `/api/grants`).
These explicit routes sit under `/casino/**`, so the sign-in gate applies and
they take precedence over the catch-all proxy. The portal's calls to the
casino's private endpoints add `x-sj-service: casino-grants`; the proxy sets it
only from server code and still strips every browser `x-sj-*` header first, and
the casino accepts it only with `SJ_TRUST_HEADERS=1`. Hub-native leagues (golf)
are not offered. No new env var, secret, IAM role or scheduler. The rules,
caps and storage are in the casino repo's `docs/fantasy-links.md`.

**Profile and sign out (one account menu everywhere).** `/profile` on this
site is the one profile page for every Strictly Jayers site. It is members-only
(sign-in gate always on, `noindex`) and has: Overview (links to hub `/settings`
for name, avatar and bio), Linked teams (the team linking that used to be an
inline picker in the casino; same `/casino/api/links*` routes), Casino stats
(links to the casino with `?card=me`, which opens your own player card), Mods
only (the link review list; only rendered for casino mods, and the casino
re-checks on every call) and Sign out. The avatar menu (Profile, Link teams,
Settings, Sign out) is one component in the www sidebar and a matching one in
the casino; both read the same menu from `GET /api/me`, which never returns an
email or id. On phones the menu and the sign-out confirm are bottom sheets.
Hub, fitness and vibe point their profile link at `{www}/profile`.

**Sign out is sign out of everything, from any site.** The Sign out button in
www, hub, fitness and vibe (and the casino's) asks the same question, "Sign out
of all Strictly Jayers sites?", and then POSTs to its own site's sign-out-all
route (same-origin only; a link or an image on another page can't trigger it):
`/api/signout-all` on www, `/api/auth/signout-all` on hub, fitness and vibe. The
confirm is one component (`SignOutDialog.tsx`, the same file in www, hub and
vibe; fitness mirrors it in `sj-chrome.js`; styles are `.sj-confirm*` in
`packages/sj-ui`), and the chain is one module (`src/lib/signout-chain.ts`, the
same file in all four apps). `packages/sj-ui/check.sh` fails CI if any copy
drifts.

There is no shared cookie, so the chain signs out here, then redirects (303)
through a hop route on each other site (`/api/auth/signout-chain?t=...`) and
ends on www `/signed-out`. The `t` token carries only site keys, never URLs:
each site maps the keys to its own configured URLs, so there is no open
redirect through `return` or `next` params. It is an HMAC (derived from
`AUTH_SECRET`) with a 2-minute expiry; a bad or expired token is a 400 and
signs nobody out. It is stateless, so it is not single-use; all it can do is
sign out the browser that presents it. The chain needs the same `AUTH_SECRET`
on all four apps (Kliff confirmed prod mounts one; the deploy workflows do too).

*Order.* The site you press Sign out on is cleared first, before anything
else, so the press always does at least what it did before. Then the browser
goes to www (the account everyone has; it ends the chain on its own page), then
hub, fitness and vibe in that fixed order, skipping the site it started on,
and finally lands on www `/signed-out`. Pressing it on www is hub, fitness,
vibe; on hub it is www, fitness, vibe; on fitness www, hub, vibe; on vibe www,
hub, fitness. The casino starts at www and has no hop of its own.

*Failure.* Every hop signs out only the site it is on and only after the token
checks out, so a failed hop can never leave things worse than before the chain
existed. If a hop is unreachable the browser stops there with an error and the
sites not yet reached stay signed in, exactly as they did when Sign out was
local-only; pressing Sign out again on any of them starts a fresh chain. A
missing `AUTH_SECRET`, or no other site configured, falls back to signing out
here only and landing where the old button did (`/login`; www `/signed-out`).
A bad, tampered or expired token is a 400 and clears nothing. A cross-site
POST to a sign-out-all route is a 403 and clears nothing.

Deploy order: hub, fitness and vibe first (they gain the sign-out-all route and
the confirm; their old local-only button goes away with it), then www, then the
casino. Until www is deployed a hub, fitness or vibe press still signs out here
and then 404s at the www hop, so ship them together. Fitness is a cached PWA:
its service worker cache name is bumped (`sj-fitness-v10`) so installed copies
pick up the new button.

Home also ships a **Coming up** event strip and **Meet the crew** links into
hub `/u/{handle}` profiles (edit handles in `lib/content.ts`). The hub chrome
links back with **Community** → `strictlyjayers.com` (`COMMUNITY_SITE_URL`).

## Local

```bash
# Portal (port 3002 — hub already uses 3000)
cd apps/www && npm install && npm run dev

# Hub (unchanged)
cd apps/web && npm run dev

# Portal unit + smoke (after npm run build for Playwright)
cd apps/www && npm test && npm run test:e2e
AUTH_DEV_BYPASS=1 npm run test:e2e:bets
AUTH_DEV_BYPASS=0 npm run test:e2e:auth
```

## Deploy

```bash
# One-time domain mapping + Spaceship DNS steps
./scripts/setup-portal-domain.sh

# Manual / CD — see .github/workflows/deploy-portal.yml
```

Push-path CD watches `apps/www/**`. Apex DNS + `SITE_URL` cutover is **landed**:
production serves `https://strictlyjayers.com` (and `www`) on `sj-www` with
`SITE_URL=https://strictlyjayers.com`. Deploy CD keeps a non-`*.run.app`
`SITE_URL`. Portal middleware 308s `www` → apex.

Re-run mapping / DNS printouts if you need them:

```
SITE_URL=https://strictlyjayers.com
FANTASY_HUB_URL=https://fantasy.strictlyjayers.com
FITNESS_URL=https://fitness.strictlyjayers.com
```

```bash
./scripts/setup-portal-domain.sh --with-www
./scripts/setup-portal-domain.sh --cutover   # only if SITE_URL was never set
```

Fantasy hub domain work stays in [HUB.md](HUB.md) (`fantasy` CNAME). Apex
mapping is intentionally separate so a portal deploy cannot clobber hub
`AUTH_URL`.

## Request access (AgentMail SMTP)

The login card (`/login`) has a **Request access** disclosure that `POST`s
JSON to `/api/access-request` (same-origin only; unauthenticated). Delivery
is plain-text SMTP. Fail-closed: if any of the env vars below is missing or
invalid, the handler returns a generic `503` and does not name the variable.

Wire these on Cloud Run `sj-www` from Secret Manager (create the secrets,
then add them to `--set-secrets` on the next portal deploy). Do not put
addresses or passwords in the repo.

| Env var | Secret Manager name | Notes |
|---|---|---|
| `SJ_ACCESS_REQUEST_TO` | `sj-access-request-to` | Inbox that receives the form (`<recipient>`) |
| `SJ_SMTP_HOST` | `sj-smtp-host` | AgentMail SMTP host: `smtp.agentmail.to` |
| `SJ_SMTP_PORT` | `sj-smtp-port` | `465` (implicit TLS) or `587` (STARTTLS) |
| `SJ_SMTP_USER` | `sj-smtp-user` | SMTP username |
| `SJ_SMTP_PASS` | `sj-smtp-pass` | SMTP password |
| `SJ_SMTP_FROM` | `sj-smtp-from` | Envelope From (must be a valid address the AgentMail account may send as) |

The requester address is never used as `From`; it is in the body and as
`Reply-To` after CR/LF stripping. A filled hidden `website` field returns the
same generic `202` confirmation and sends nothing.

Throttle is an in-memory sliding window **per Cloud Run instance** (bounded
map): per connecting IP, per email, and a process-wide cap so rotating
identities cannot flood SMTP. IP keys use the **rightmost** `X-Forwarded-For`
hop (Cloud Run / GCLB append the connecting address; the leftmost hop and
`X-Real-IP` are client-controlled). It is not a global quota — extra
instances each have their own bucket. Vercel previews need the same env vars
or the form returns `503`. Outbound SMTP is blocked in CI / this VM; unit
tests inject a mock transport.
