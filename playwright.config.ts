import { defineConfig, devices } from "@playwright/test";

// Browser tests against a running deployment. CI points E2E_BASE_URL at each
// preview (.github/workflows/e2e.yml); locally it's `bun run build && bun start`.
export default defineConfig({
  testDir: "e2e",
  // Not *.test.ts or *.spec.ts: `bun test` would pick those up too.
  testMatch: "**/*.e2e.ts",
  // The signed-in test writes to one shared account, so nothing runs at once.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "retain-on-failure",
  },
});
