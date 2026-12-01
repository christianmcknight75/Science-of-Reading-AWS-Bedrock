import { test, type Page } from "@playwright/test";
import { anon, asAdmin, fast, slow } from "./helpers";

// On-demand screenshots of every screen at 390px and 1280px: `npm run screenshots`
// -> docs-screens/v2/<width>/NN-name.png (mock mode, so the pictures show example content).
// Skipped in normal test runs. The numbered files directly in docs-screens/ are the "before" set.

interface Shot {
  file: string;
  hash: string;
  slow?: boolean;
  as?: "anon" | "admin";
  setup?: (p: Page) => Promise<void>;
  /** also shot at 1920px (projector) */
  board?: boolean;
}

const build = async (p: Page) => {
  await p.getByRole("button", { name: "Build the activity" }).click();
  await p.getByRole("heading", { name: "Rain or Shine Sort", level: 2 }).waitFor();
};
const toBoard = async (p: Page) => {
  await build(p);
  await p.getByRole("button", { name: "Show on the class board" }).click();
};
const SHOTS: Shot[] = [
  { file: "01-sign-in", hash: "#/signin", as: "anon" },
  { file: "02-request-access", hash: "#/request-access", as: "anon" },
  { file: "03-setup-helper", hash: "#/setup" },
  { file: "04-home", hash: "#/" },
  {
    file: "05-home-picker",
    hash: "#/",
    setup: async (p) => {
      await p.getByRole("button", { name: "Planning a lesson" }).click();
    },
  },
  {
    file: "06-user-menu",
    hash: "#/",
    setup: async (p) => {
      await p.getByRole("button", { name: /Demo Teacher/ }).click();
    },
  },
  {
    file: "07-answer",
    hash: "#/ask",
    setup: async (p) => {
      await p.locator("#ask-here").fill("My kids know letter sounds but can't read words");
      await p.locator("#ask-here").press("Enter");
      await p.getByRole("heading", { name: "Research says" }).waitFor();
    },
  },
  { file: "08-lesson-plans", hash: "#/plans" },
  { file: "09-lesson-plan", hash: "#/plans/1" },
  { file: "10-check-what-i-wrote", hash: "#/plans/check" },
  { file: "11-build-activity", hash: "#/activities", setup: build },
  {
    file: "12-board-setup",
    hash: "#/activities",
    setup: toBoard,
    board: true,
  },
  {
    file: "13-board-view",
    hash: "#/activities",
    board: true,
    setup: async (p) => {
      await toBoard(p);
      await p.getByRole("button", { name: /Start the board/ }).click();
      await p.keyboard.press("Space");
      await p.keyboard.press("r");
    },
  },
  {
    file: "14-teacher-view",
    hash: "#/activities",
    setup: async (p) => {
      await toBoard(p);
      const id = /activities\/(\d+)\/board/.exec(p.url())![1];
      await p.goto(`/#/activities/${id}/board/teacher`);
      await p.getByRole("heading", { name: "Teacher view" }).waitFor();
    },
  },
  {
    file: "15-reading-behaviors",
    hash: "#/behaviors",
    setup: async (p) => {
      await p.getByRole("button", { name: /Looked at the picture/ }).click();
      await p.getByRole("button", { name: /Said “jump”/ }).click();
      await p.getByRole("button", { name: "Show me what to try" }).click();
      await p.getByText("Start here").waitFor();
    },
  },
  { file: "16-my-classes", hash: "#/classes" },
  { file: "17-class-page", hash: "#/classes/1" },
  { file: "18-new-class", hash: "#/classes/new" },
  { file: "19-learning-saved", hash: "#/learning/saved" },
  { file: "20-learning-trainings", hash: "#/learning/trainings" },
  { file: "21-learning-library", hash: "#/learning/library" },
  { file: "22-your-activity", hash: "#/activity" },
  { file: "23-make-a-story", hash: "#/teaching/story?group=1" },
];

for (const width of [1280, 390, 1920]) {
  for (const s of SHOTS) {
    if (width === 1920 && !s.board) continue;
    test(`screenshot ${width} ${s.file}`, async ({ page }) => {
      test.skip(!process.env.SHOTS, "run with npm run screenshots");
      await (s.slow
        ? slow(page)
        : s.as === "anon"
          ? anon(page)
          : s.as === "admin"
            ? asAdmin(page)
            : fast(page));
      await page.setViewportSize({
        width,
        height: width === 390 ? 844 : width === 1920 ? 1080 : 900,
      });
      await page.goto(`/${s.hash}`);
      await page.waitForSelector("h1");
      if (s.setup) await s.setup(page);
      await page.waitForTimeout(400);
      await page.screenshot({ path: `docs-screens/v2/${width}/${s.file}.png`, fullPage: true });
    });
  }
}
