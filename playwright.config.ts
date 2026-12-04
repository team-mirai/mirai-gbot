import { defineConfig } from "@playwright/test";

const port = 3100;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "./tests",
  workers: 1,
  use: {
    baseURL,
    browserName: "chromium",
    // Allow axe to inject its browser-side script without changing app headers.
    bypassCSP: true,
    reducedMotion: "reduce",
    serviceWorkers: "block",
  },
  webServer: {
    command: `npm run start -- --hostname 127.0.0.1 --port ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    env: { OPENROUTER_API_KEY: "" },
  },
});
