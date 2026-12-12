// Every menu of the PaiFai back office, run against a throwaway copy on port 8094.
// TARGET=cloud runs the same tests against the Cloudflare Worker (wrangler dev) instead.
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "tests",
  fullyParallel: false,
  workers: 1,                       // one shared server: tests run in file order
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["./scripts/report.js", { outDir: "report" }]],
  use: {
    baseURL: "http://localhost:8094",
    channel: "chrome",
    viewport: { width: 1500, height: 940 },
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
    screenshot: "only-on-failure",
    acceptDownloads: true
  },
  webServer: {
    command: "bash scripts/serve.sh",
    url: "http://localhost:8094/api/version",
    reuseExistingServer: false,
    timeout: 60_000
  }
});
