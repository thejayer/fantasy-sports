import path from "node:path";

import { defineConfig } from "@playwright/test";

import base from "./playwright.config";

const port = Number(process.env.SETUP_E2E_PORT ?? 3007);
const baseURL = `http://127.0.0.1:${port}`;
const appRoot = __dirname;
const webServer = base.webServer && !Array.isArray(base.webServer) ? base.webServer : null;

export default defineConfig({
  ...base,
  testMatch: /setup\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  use: {
    ...base.use,
    baseURL,
  },
  webServer: webServer
    ? {
        ...webServer,
        command: `rm -rf "${path.join(appRoot, ".next", "e2e-vibe-setup")}" && ${webServer.command}`,
        url: `${baseURL}/api/health`,
        reuseExistingServer: false,
        env: {
          ...webServer.env,
          HOSTNAME: "127.0.0.1",
          PORT: String(port),
          SITE_URL: baseURL,
          AUTH_URL: baseURL,
          AUTH_DEV_BYPASS: "1",
          SJ_VIBE_SEED: "0",
          SJ_VIBE_DIR: path.join(appRoot, ".next", "e2e-vibe-setup"),
        },
      }
    : undefined,
});
