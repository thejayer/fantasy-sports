const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const publicDir = path.join(root, "public");
const read = (file) => fs.readFileSync(path.join(publicDir, file), "utf8");
const exists = (file) => fs.existsSync(path.join(publicDir, file));

const requiredFiles = [
  "app.html",
  "styles.css",
  "sj-ui/index.css",
  "sj-ui/tokens.css",
  "sj-ui/components.css",
  "sj-chrome.js",
  "utils.js",
  "hevy-import.js",
  "data.js",
  "store.js",
  "timers.js",
  "analytics.js",
  "render.js",
  "events.js",
  "progress-daily.js",
  "sync.js",
  "app.js",
  "service-worker.js",
  "manifest.webmanifest",
  "assets/app-icon.svg",
  "assets/court-course.svg",
  "fonts/Archivo-latin-400.woff2",
];

const requiredScripts = [
  "sj-chrome.js",
  "utils.js",
  "hevy-import.js",
  "data.js",
  "store.js",
  "timers.js",
  "analytics.js",
  "render.js",
  "events.js",
  "progress-daily.js",
  "sync.js",
];

const errors = [];

for (const file of requiredFiles) {
  if (!exists(file)) errors.push(`Missing required file: ${file}`);
}

const indexHtml = exists("app.html") ? read("app.html") : "";
let previousIndex = -1;
for (const script of requiredScripts) {
  const markerRe = new RegExp(`<script src="${script}(?:\\?v=\\d+)?"></script>`);
  const markerIndex = indexHtml.search(markerRe);
  if (markerIndex === -1) {
    errors.push(`app.html does not load ${script}`);
  } else if (markerIndex < previousIndex) {
    errors.push(`app.html loads ${script} out of order`);
  }
  previousIndex = markerIndex;
}

const syncSource = exists("sync.js") ? read("sync.js") : "";
if (!/script\.src = "app\.js(\?v=\d+)?"/.test(syncSource) && !syncSource.includes('src="app.js"')) {
  errors.push("sync.js must load app.js after /api/me hydrate");
}
if (!indexHtml.includes('id="sjAccount"') || !indexHtml.includes("Sign out")) {
  errors.push("app.html should expose SJ sign-out chrome");
}

if (!indexHtml.includes("Strictly Jayers")) {
  errors.push("app.html should use Strictly Jayers chrome");
}
if (!exists("favicon.ico")) {
  errors.push("Missing required file: favicon.ico");
}
if (!indexHtml.includes('href="/favicon.ico"')) {
  errors.push("app.html should expose /favicon.ico for browser chrome");
}
if (!indexHtml.includes('class="page-hero"')) {
  errors.push("app.html should use the SJ page-hero, not athlete-log brand chrome");
}
if (!indexHtml.includes("nav-more-toggle") || !indexHtml.includes('id="navMore"')) {
  errors.push("app.html should keep a short primary nav and put extra sections behind More");
}
if (!/id="navMore"[^>]*\bhidden\b/.test(indexHtml)) {
  errors.push("app.html #navMore must start hidden until More is opened");
}
if (!indexHtml.includes("today-summary")) {
  errors.push("app.html should lead the dashboard with a short today summary");
}
if (!indexHtml.includes("home-log") || !indexHtml.includes("homeRecentSessions")) {
  errors.push("app.html should keep a log-first recent-session strip on the dashboard");
}
if (!indexHtml.includes("Log session →")) {
  errors.push("app.html should keep a Log session CTA in the first look");
}
if (indexHtml.includes("Hybrid training cockpit")) {
  errors.push("app.html should not lead with the Hybrid training cockpit");
}
const primaryNavMatch = indexHtml.match(/class="nav-primary"([\s\S]*?)<\/div>/);
const primaryViewCount = primaryNavMatch
  ? (primaryNavMatch[1].match(/data-view="/g) || []).length
  : 0;
if (primaryViewCount > 4) {
  errors.push(`app.html primary nav should have at most 4 views, found ${primaryViewCount}`);
}
if (indexHtml.includes("Athlete Log")) {
  errors.push("app.html still brands as Athlete Log");
}
if (indexHtml.includes("#cc0000")) {
  errors.push("app.html still uses the Texas Tech red token");
}
if (
  !indexHtml.includes('id="hevyCsvFile"') ||
  !indexHtml.includes('id="hevyCsvText"') ||
  !indexHtml.includes('id="importHevy"')
) {
  errors.push("app.html should expose Hevy CSV file picker, paste, and import");
}

const styles = exists("styles.css") ? read("styles.css") : "";
if (styles.includes("#cc0000")) {
  errors.push("styles.css still uses the Texas Tech red token");
}
if (!styles.includes("--color-accent") || !styles.includes("Archivo")) {
  errors.push("styles.css should use Modernist tokens and Archivo");
}
if (/nav-list[\s\S]{0,120}repeat\(\s*12/.test(styles)) {
  errors.push("styles.css must not keep the athlete-log 12-col .nav-list grid");
}
if (/^\s*\.nav-primary\s*,\s*\.nav-more\s*\{/m.test(styles)) {
  errors.push("styles.css must not set display on .nav-primary and .nav-more together");
}
if (!styles.includes(".nav-more:not(.is-open)") || !styles.includes("display: none !important")) {
  errors.push("styles.css must hide .nav-more until .is-open with a rule leftover flex/grid cannot override");
}

const manifest = exists("manifest.webmanifest") ? JSON.parse(read("manifest.webmanifest")) : {};
if (manifest.name !== "Strictly Jayers Fitness") {
  errors.push("manifest.webmanifest name should be Strictly Jayers Fitness");
}
if (manifest.theme_color !== "#ec3013") {
  errors.push("manifest.webmanifest theme_color should be Signal Red");
}
if (!Array.isArray(manifest.icons) || !manifest.icons.length) {
  errors.push("manifest.webmanifest must define icons");
}

const serviceWorker = exists("service-worker.js") ? read("service-worker.js") : "";
for (const file of requiredFiles.filter((file) => file !== "service-worker.js")) {
  const cachePath = `./${file}`;
  if (!serviceWorker.includes(cachePath)) {
    errors.push(`service-worker.js does not cache ${cachePath}`);
  }
}
if (!serviceWorker.includes("/api/") || !serviceWorker.includes("/_next/")) {
  errors.push("service-worker.js must bypass /api/ and /_next/");
}
if (!serviceWorker.includes("sj-fitness-v13")) {
  errors.push("service-worker.js must bump the cache name to sj-fitness-v13");
}
if (!serviceWorker.includes("isCacheable") || !serviceWorker.includes("response.ok && !response.redirected")) {
  errors.push("service-worker.js must skip redirected/non-OK responses so login HTML is never cached as the shell");
}
if (!serviceWorker.includes("isShellRequest")) {
  errors.push("service-worker.js must network-first HTML/CSS/JS so deploys replace the shell");
}
if (!indexHtml.includes("crossorigin=\"use-credentials\"")) {
  errors.push("app.html manifest link must send credentials");
}
if (!indexHtml.includes("sj-mark")) {
  errors.push("app.html must render the red SJ mark");
}
if (!indexHtml.includes("?v=13")) {
  errors.push("app.html must cache-bust shell CSS/JS with ?v=13");
}

const appSource = [...requiredScripts, "app.js"].map((file) => read(file)).join("\n");
for (const symbol of [
  "renderGolfGps",
  "saveGpsRoundToLog",
  "normalizeGolfClubBag",
  "parseCsvRow",
  "parseHevyCsv",
  "mergeHevySessions",
]) {
  if (!appSource.includes(symbol)) errors.push(`Expected app symbol missing: ${symbol}`);
}

if (errors.length) {
  console.error(errors.map((error) => `- ${error}`).join("\n"));
  process.exit(1);
}

console.log("Fitness app verification passed.");
