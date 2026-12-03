import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e-showcase",
  outputDir: "test-results/showcase",
  use: { baseURL: "http://localhost:5176" },
  webServer: {
    command: "npm run dev -- --port 5176 --strictPort",
    url: "http://localhost:5176",
    env: {
      VITE_API_MODE: "real",
      VITE_AUTH_MODE: "supabase",
      VITE_API_URL: "http://localhost:5176",
      VITE_SUPABASE_URL: "https://example.supabase.co",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_example",
    },
  },
});
