import { test, type Page } from "@playwright/test";
import { anon, asAdmin, fast, slow } from "./helpers";

// On-demand screenshots of every screen at 390px and 1280px: `npm run screenshots`
// -> docs-screens/after/<width>/NN-name.png (mock mode, so the pictures show example content).
// Skipped in normal test runs. The numbered files directly in docs-screens/ are the "before" set.
const ASK = "#/ask?q=My%20kids%20know%20letter%20sounds%20but%20can't%20read%20words";

interface Shot {
  file: string;
  hash: string;
  slow?: boolean;
  as?: "anon" | "admin";
  setup?: (p: Page) => Promise<void>;
}

const SHOTS: Shot[] = [
  { file: "01-home", hash: "#/" },
  { file: "02-answer", hash: ASK },
  {
    file: "03-answer-sources-panel",
    hash: ASK,
    setup: async (p) => {
      await p
        .getByRole("button", { name: /^Source 1:/ })
        .first()
        .click();
      await p.getByRole("dialog").waitFor();
    },
  },
  { file: "04-loading", hash: ASK, slow: true },
  { file: "05-no-research", hash: "#/ask?q=How%20do%20I%20grow%20tomatoes" },
  { file: "06-make-a-story", hash: "#/teaching/story?group=1" },
  { file: "07-my-groups", hash: "#/classes" },
  { file: "08-new-group", hash: "#/classes/new" },
  { file: "09-group-folder", hash: "#/classes/1" },
  { file: "10-lesson-plan", hash: "#/plans/1" },
  { file: "11-plan-a-lesson", hash: "#/plans/new?group=1" },
  { file: "12-lesson-plans", hash: "#/plans" },
  {
    file: "13-why-is-a-kid-stuck",
    hash: "#/teaching/stuck",
    setup: async (p) => {
      await p.getByRole("button", { name: "Guesses from pictures" }).click();
      await p.getByRole("button", { name: "Skips word endings" }).click();
      await p.getByRole("button", { name: "Find the skill" }).click();
      await p.getByText(/Skill to work on/).waitFor();
    },
  },
  { file: "14-research-library", hash: "#/library" },
  { file: "15-my-training", hash: "#/training" },
  { file: "16-training-topic", hash: "#/training/topic/segmenting" },
  { file: "17-refreshers", hash: "#/training/refreshers" },
  { file: "18-settings", hash: "#/settings" },
  {
    file: "19-class-board",
    hash: "#/board?mode=words&title=Robot%20Talk&group=Group%20B&skill=putting%20sounds%20together&words=sat,pin,fan",
  },
  { file: "20-sign-in", hash: "#/signin", as: "anon" },
  { file: "21-request-access", hash: "#/request-access", as: "anon" },
  { file: "22-request-received", hash: "#/request-received", as: "anon" },
  { file: "23-forgot-password", hash: "#/forgot-password", as: "anon" },
  {
    file: "24-admin-access-requests",
    hash: "#/admin",
    as: "admin",
    setup: async (p) => {
      await p.getByRole("tab", { name: "Access requests" }).click();
      await p.getByText("Example Teacher One").waitFor();
    },
  },
];

for (const width of [1280, 390]) {
  for (const s of SHOTS) {
    test(`screenshot ${width} ${s.file}`, async ({ page }) => {
      test.skip(!process.env.SHOTS, "run with npm run screenshots");
      await (s.slow
        ? slow(page)
        : s.as === "anon"
          ? anon(page)
          : s.as === "admin"
            ? asAdmin(page)
            : fast(page));
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.goto(`/${s.hash}`);
      await page.waitForSelector("h1");
      if (s.setup) await s.setup(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `docs-screens/after/${width}/${s.file}.png`, fullPage: true });
    });
  }
}
