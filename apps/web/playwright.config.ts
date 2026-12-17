import { defineConfig, devices } from "@playwright/test";

const externalAuthUrl = process.env.AUTH_SERVICE_URL?.trim();
const authServiceUrl = externalAuthUrl || "http://127.0.0.1:8011";
const authIssuer = process.env.AUTH_JWT_ISSUER?.trim() || "auth-service";
const authAudience = process.env.AUTH_JWT_AUDIENCE?.trim() || "backoffice";

const webServers = [];

if (!externalAuthUrl) {
  webServers.push({
    command: "node e2e/support/fake-auth-server.mjs",
    url: "http://127.0.0.1:8011/health",
    reuseExistingServer: false,
    timeout: 30_000,
    env: {
      ...process.env,
      AUTH_SERVER_PORT: "8011",
      AUTH_JWT_ISSUER: authIssuer,
      AUTH_JWT_AUDIENCE: authAudience,
    },
  });
}

webServers.push({
  command: "pnpm start --hostname 127.0.0.1 --port 3000",
  url: "http://127.0.0.1:3000",
  reuseExistingServer: false,
  timeout: 60_000,
  env: {
    ...process.env,
    AUTH_SERVICE_URL: authServiceUrl,
    AUTH_JWT_ISSUER: authIssuer,
    AUTH_JWT_AUDIENCE: authAudience,
    ...(!externalAuthUrl
      ? {
          AUTH_JWKS_URL: "http://127.0.0.1:8011/.well-known/jwks.json",
          AUTH_JWT_PUBLIC_KEY: "",
        }
      : {}),
  },
});

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  fullyParallel: false,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:3000",
    launchOptions: {
      slowMo: 120,
    },
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: webServers,
});
