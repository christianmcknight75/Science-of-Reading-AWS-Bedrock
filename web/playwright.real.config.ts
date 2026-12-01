import { defineConfig } from "@playwright/test";

// Real mode: the app talks to a LOCAL API (no mock data, fake model only, no AWS).
// Easiest: REAL_ADMIN_PASSWORD=<pw> make e2e-real  (sets RATE_LIMIT_PER_MINUTE=60 automatically).
//
// Manual start: cd api && AUTH_MODE=local QA_ENABLED=true LLM_MODE=fake \
//   RATE_LIMIT_PER_MINUTE=60 CORS_ORIGINS=http://localhost:5175 \
//   uv run uvicorn app.main:app --port 8001
// then: REAL_ADMIN_EMAIL=... REAL_ADMIN_PASSWORD=... npm run e2e:real
//
// RATE_LIMIT_PER_MINUTE=60 is required: the default (6/min) throttles the serial test suite.
const API = process.env.REAL_API ?? "http://localhost:8001";
export default defineConfig({
  testDir: "e2e-real",
  workers: 1,
  timeout: 90_000,
  use: { baseURL: "http://localhost:5175", reducedMotion: "reduce" },
  projects: [{ name: "desktop", use: { viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: "npm run dev -- --port 5175 --strictPort",
    url: "http://localhost:5175",
    env: { VITE_API_MODE: "real", VITE_API_URL: API },
    reuseExistingServer: false,
  },
});
