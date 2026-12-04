import { expect, test, type Page } from "@playwright/test";
import {
  askQuestion,
  expectNoHorizontalScroll,
  expectNoSeriousViolations,
  expectTargets,
  fast,
  slow,
} from "./helpers";

test("remove a class from the sidebar after confirmation", async ({ page }) => {
  await fast(page);
  await page.goto("/#/classes/1");
  const nav = page.getByRole("navigation", { name: "Main" });
  const remove = nav.getByRole("button", { name: /Remove class/ }).first();
  await remove.focus();
  const label = await remove.getAttribute("aria-label");
  await remove.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText(/Saved plans and answers stay in your library/)).toBeVisible();
  await dialog.getByRole("button", { name: "Keep it" }).click();
  await expect(nav.getByRole("button", { name: label! })).toHaveCount(1);
  await nav.getByRole("button", { name: label! }).focus();
  await nav.getByRole("button", { name: label! }).click();
  await dialog.getByRole("button", { name: "Remove class" }).click();
  await expect(nav.getByRole("button", { name: label! })).toHaveCount(0);
  await expect(page).not.toHaveURL(/#\/classes\/1$/);
});

// The 2026-11-29 redesign: guided picker, one "My learning" item, helper colour, voice flag off,
// class board, set-up, your activity, check what I wrote. Keyboard-only where it matters.

async function buildActivity(page: Page) {
  await page.goto("/#/activities");
  await page.getByRole("button", { name: "Build the activity" }).click();
  await expect(page.getByRole("heading", { name: "Rain or Shine Sort" })).toBeVisible();
}

// Regression for the CI flake: the sample classes are stamped one after another and the list is
// sorted newest first. On a fast machine they share one millisecond (stable order: Grade 2 first);
// on a slow one the clock ticks between them and Kindergarten came first, so the default class built
// "Sound Sort" instead of "Rain or Shine Sort". The order must not depend on the clock.
test("the first class is the same however fast the machine is (clock ticks 1 ms per read)", async ({
  page,
}) => {
  await fast(page);
  await page.addInitScript(() => {
    const Real = Date;
    let tick = 0;
    class Ticking extends Real {
      constructor(...args: unknown[]) {
        // @ts-expect-error forwarding the usual constructor arguments
        super(...(args.length ? args : [Real.now() + tick++]));
      }
    }
    window.Date = Ticking as unknown as DateConstructor;
  });
  await buildActivity(page);
  await expect(page.getByLabel("1. Which class?")).toHaveValue("1");
});

test("voice input is hidden (not disabled) while the flag is off", async ({ page }) => {
  await fast(page);
  for (const h of ["#/", "#/behaviors", "#/activities"]) {
    await page.goto(`/${h}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("button", { name: /Say it|Ask out loud/ })).toHaveCount(0);
  }
  await page.goto("/#/");
  await page.getByRole("button", { name: /Demo Teacher/ }).click();
  await expect(page.getByText("Talk instead of typing")).toHaveCount(0);
});

test("rename opens helper dialog and accessibility has its own settings link", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await page.getByRole("button", { name: /Demo Teacher/ }).click();
  await page.getByRole("button", { name: "Rename" }).click();
  const dialog = page.getByRole("dialog", { name: "Rename your helper" });
  await dialog.getByLabel("Helper name").fill("Sunny");
  await dialog.getByRole("button", { name: "Save name" }).click();
  await expect(dialog).toHaveCount(0);
  await page.getByRole("button", { name: /Demo Teacher/ }).click();
  await expect(page.getByTestId("helper-name")).toHaveText("Sunny");
  await page
    .getByRole("link", { name: "Accessibility: text size, fonts, contrast, motion" })
    .click();
  await expect(page).toHaveURL(/#\/settings$/);
});

test("planning suggestions accept another topic without putting it in the URL", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/");
  await page.getByRole("button", { name: "Planning a lesson" }).click();
  await page.getByRole("button", { name: "Another topic…" }).click();
  await page.getByLabel("Your topic").fill("vowel teams");
  await page.getByRole("button", { name: "How do I plan a vowel teams lesson?" }).click();
  await expect(page).toHaveURL(/#\/ask\?r=/);
  expect(page.url()).not.toContain("vowel");
});

test("one My learning item in the sidebar; three tabs with their own URLs; back button works", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "My learning" })).toHaveCount(1);
  for (const name of ["Saved answers", "Trainings I’ve done", "Research library"])
    await expect(nav.getByRole("link", { name })).toHaveCount(0);
  await nav.getByRole("link", { name: "My learning" }).click();
  await expect(page).toHaveURL(/#\/learning\/saved$/);
  const tabs = page.getByRole("navigation", { name: "My learning sections" });
  await tabs.getByRole("link", { name: "Trainings I’ve done" }).click();
  await expect(page).toHaveURL(/#\/learning\/trainings$/);
  await expect(page.getByText(/never reported to anyone/)).toBeVisible();
  await tabs.getByRole("link", { name: "Research library" }).click();
  await expect(page).toHaveURL(/#\/learning\/library$/);
  await expect(page.getByText(/approved sources/).first()).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/#\/learning\/trainings$/);
  await expect(tabs.getByRole("link", { name: "Trainings I’ve done" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expectNoSeriousViolations(page);
});

test("the same destination is never listed twice in one view", async ({ page }) => {
  await fast(page);
  for (const h of ["#/", "#/learning/saved", "#/classes", "#/behaviors", "#/plans"]) {
    await page.goto(`/${h}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const links = await page
      .getByRole("navigation", { name: "Main" })
      .getByRole("link")
      .evaluateAll((els) =>
        els.map((e) => `${e.getAttribute("href")}|${(e.textContent ?? "").trim()}`),
      );
    const hrefs = links.map((l) => l.split("|")[0]);
    expect(new Set(hrefs).size, `duplicate sidebar destinations on ${h}: ${hrefs}`).toBe(
      hrefs.length,
    );
    // a tab on the page never repeats a sidebar label
    const tabLabels = await page
      .getByRole("main")
      .getByRole("navigation")
      .getByRole("link")
      .allTextContents();
    const sidebar = links.map((l) => l.split("|")[1]);
    for (const t of tabLabels) expect(sidebar, `${t} on ${h}`).not.toContain(t.trim());
  }
});

test("guided picker works by keyboard alone", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  const plan = page.getByRole("button", { name: "Planning a lesson" });
  await plan.focus();
  await page.keyboard.press("Space");
  await expect(plan).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("heading", { name: /2\. Pick a question for Grade 2/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /^How do I plan a/ }).focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#\/ask\?r=[a-z0-9]+$/);
});

test("Finish setting up banner shows progress and links to set-up", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  const banner = page.getByRole("note").filter({ hasText: "Finish setting up" });
  await expect(banner).toContainText("3 of 4 done");
  await banner.getByRole("link", { name: "Finish setup" }).click();
  await expect(page).toHaveURL(/#\/setup$/);
});

test("set-up by keyboard: name and colour change the helper everywhere, then the banner goes", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/setup");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Give your helper a name");
  await expect(page.getByRole("button", { name: "Pip" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill("Hoot");
  await page.getByRole("radio", { name: "Plum" }).focus();
  await page.keyboard.press("Space");
  await expect(page.getByTestId("mascot-setup")).toHaveAttribute("data-helper-color", "plum");
  await expect(page.getByTestId("preview-name")).toHaveText("Hoot");
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Next: your classes" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your classes");
  await page.getByRole("button", { name: "Finish" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Let’s find what you need");
  await expect(page.getByRole("note").filter({ hasText: "Finish setting up" })).toHaveCount(0);
  await expect(page.getByTestId("mascot").first()).toHaveAttribute("data-helper-color", "plum");
  await expect(page.getByText(/Pick one above and Hoot will suggest/)).toBeVisible();
});

test("a name is refused as the helper's name", async ({ page }) => {
  await fast(page);
  await page.goto("/#/setup");
  await page.getByLabel("Name", { exact: true }).fill("Jamal");
  await page.getByRole("button", { name: "Next: your classes" }).click();
  await expect(page.getByRole("alert")).toContainText(/names/i);
});

test("class board: setup, board and keys (space, R, arrows, Esc), targets 64px, no script on the board", async ({
  page,
}) => {
  await fast(page);
  await buildActivity(page);
  await expect(page.getByText("Every word checked")).toBeVisible();
  await page.getByRole("button", { name: "Show on the class board" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Put this on the projector");
  await expectNoSeriousViolations(page);
  await expectTargets(page, 64);
  await page.getByRole("radio", { name: /One screen/ }).check({ force: true });
  await page.getByRole("button", { name: /Start the board/ }).click();
  await expect(page.getByText("Word 1 of 8")).toBeVisible();
  await expect(page.getByText("Listen", { exact: true })).toBeVisible();
  // the board never shows the teacher's script, and hides the word until it is revealed
  await expect(page.getByText(/Listen for the long a/)).toHaveCount(0);
  await expect(page.locator("mark")).toHaveCount(0);
  await expectNoSeriousViolations(page);
  await expectTargets(page, 64);
  await page.keyboard.press("r");
  await expect(page.locator("mark")).toHaveText("ai");
  await expect(page.getByText("ai wall").first()).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.getByText("Word 2 of 8")).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("Word 1 of 8")).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Word 2 of 8")).toBeVisible();
  // text size controls still work
  const before = await page.locator("html").evaluate((e) => getComputedStyle(e).fontSize);
  await page.getByRole("button", { name: /bigger text/i }).click();
  const after = await page.locator("html").evaluate((e) => getComputedStyle(e).fontSize);
  expect(parseFloat(after)).toBeGreaterThan(parseFloat(before));
  await page.keyboard.press("Escape");
  await expect(page.getByRole("heading", { name: "Rain or Shine Sort", level: 2 })).toBeVisible();
});

test("teacher view keeps the script and answer for the laptop", async ({ page }) => {
  await fast(page);
  await buildActivity(page);
  const url = page.url();
  void url;
  await page.getByRole("button", { name: "Show on the class board" }).click();
  const id = /activities\/(\d+)\/board/.exec(page.url())![1];
  await page.goto(`/#/activities/${id}/board/teacher`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Teacher view");
  await expect(page.getByText(/Answer: ai wall/)).toBeVisible();
  await expect(page.getByText(/Listen for the long a/)).toBeVisible();
  await expect(page.getByText(/stay on your laptop/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await expectTargets(page, 48);
  await page.keyboard.press("Space");
  await expect(page.getByText("Word 2 of 8")).toBeVisible();
});

test("class activity: every word is checked, counts as a card, and 1920px board has no sideways scroll", async ({
  page,
}) => {
  await fast(page);
  await buildActivity(page);
  await expect(page.getByText(/Words to call/)).toBeVisible();
  await expect(page.getByText(/not a research finding/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.getByRole("button", { name: "Show on the class board" }).click();
  await page.getByRole("button", { name: /Start the board/ }).click();
  await expectNoHorizontalScroll(page);
});

test("Your activity: bars carry numbers, text summary and table exist, months move", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/activity");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/20\d\d/);
  await expect(page.getByText(/questions asked this month/).first()).toBeVisible();
  await expect(page.locator("figure p.sr-only").first()).toContainText("By week:");
  await expect(page.locator("figure table.sr-only tbody tr").first()).toBeVisible();
  await page.getByRole("button", { name: "Lesson plans made" }).click();
  await expect(page.getByText(/lesson plans made this month/).first()).toBeVisible();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(page).toHaveURL(/#\/activity\?month=/);
  await expect(page.getByRole("button", { name: "Next month" })).toBeEnabled();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("Check what I wrote: a name is refused; a plan gets notes, not a score", async ({ page }) => {
  await fast(page);
  await page.goto("/#/plans/check");
  const box = page.getByLabel("Your lesson plan");
  await box.fill(
    "Objective: Students will read 8 of 10 words with 80% accuracy.\nJamal reads first.",
  );
  await page.getByRole("button", { name: "Check my plan" }).click();
  await expect(
    page
      .getByRole("alert")
      .or(page.getByText(/leave out names/))
      .first(),
  ).toBeVisible();
  await box.fill(
    "Objective: Students will read 8 of 10 words with 80% accuracy.\nStandard RF.2.3\nResearch shows blending helps.",
  );
  await page.getByRole("button", { name: "Check my plan" }).click();
  await expect(page.getByRole("heading", { name: "Lesson design check" })).toBeVisible();
  await expect(page.getByText(/does not rate you/)).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("school template: the results picker retains the uploaded template", async ({ page }) => {
  await fast(page);
  await page.goto("/#/plans");
  await page.locator("#school-file").setInputFiles({
    name: "BDA Lesson Plan Template.docx",
    mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    buffer: Buffer.from("x"),
  });
  await expect(page.getByText("11 sections found")).toBeVisible();
  await page.goto("/#/plans/new");
  const picker = page.getByLabel("Template", { exact: true });
  await expect(picker.getByRole("option", { name: /Gradual Release/i })).toHaveCount(1);
  await picker.selectOption({ label: "BDA Lesson Plan Template" });
  await expect(picker).toHaveValue(/^teacher:[0-9]+$/);
  const selected = await picker.inputValue();
  await page.getByLabel("Skill or topic").fill("Common vowel teams");
  await page.getByRole("button", { name: "Build this lesson" }).click();
  await expect(page).toHaveURL(/#\/plans\/\d+$/);
  await expect(page.getByLabel("Change the template")).toHaveValue(selected);
  await expect(page.locator("#tpl option:checked")).toHaveText("BDA Lesson Plan Template");

  const words = ["rain", "boat", "train", "coat", "seat"];
  const minutes = [3, 5, 5, 5, 2];
  const activities = words.map(
    (word, i) =>
      `${minutes[i]} min | Write ${word} on the board and ask learners to circle the vowel team. ` +
      "Give partners quiet time to blend the word and explain how they read it. " +
      "Listen to each response, model how to correct a missed sound, and let partners try again. " +
      `Ask each learner to read ${word} independently and underline the letters that work together.`,
  );
  const planId = Number(page.url().split("/").pop());
  await page.evaluate(
    ({ id, activityText }) => {
      const key = "rh-mock-state-v2";
      const state = JSON.parse(localStorage.getItem(key) ?? "{}");
      const plan = state.plans.find((p: { id: number }) => p.id === id);
      plan.sections.push({
        id: "timed",
        heading: "Instructional sequence",
        kind: "suggestion",
        type: "long_text",
        text: activityText,
        minutes: 20,
        max_edit_length: 3550,
        citations: [],
      });
      localStorage.setItem(key, JSON.stringify(state));
    },
    { id: planId, activityText: activities.join("\n") },
  );
  await page.reload();
  const sequence = page.getByRole("article", { name: /Instructional sequence/ });
  for (const activity of activities) await expect(sequence).toContainText(activity);
  await sequence.getByRole("button", { name: "Edit this step" }).click();
  const editor = sequence.getByRole("textbox", { name: "Edit Instructional sequence" });
  await expect(editor).toHaveValue(activities.join("\n"));
  await expect(editor).toHaveAttribute("maxlength", "3550");
  await expectNoSeriousViolations(page);
});

test("school template accepts PDF files", async ({ page }) => {
  await fast(page);
  await page.goto("/#/plans");
  await expect(page.locator("#school-file")).toHaveAttribute("accept", /\.pdf/);
  await page.locator("#school-file").setInputFiles({
    name: "sample.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("example"),
  });
  await expect(page.getByText("sample", { exact: true })).toBeVisible();
  await expect(page.getByText(/original file not kept/)).toBeVisible();
});

test("reading behaviors: who it is about, ranked results with labels, follow-ups", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/behaviors");
  await page.getByText("A small group").click();
  await page.getByRole("button", { name: /Looked at the picture/ }).click();
  await page.getByRole("button", { name: /Said “jump”/ }).click();
  await page.getByRole("button", { name: "Show me what to try" }).click();
  await expect(page.getByText("Start here")).toBeVisible();
  await expect(page.getByText("Then this")).toBeVisible();
  await expect(page.getByText(/this small group/).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Build an activity for this" })).toBeVisible();
  await expect(page.getByText(/not a diagnosis/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("new screens pass axe in high contrast too", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await page.getByRole("button", { name: /Demo Teacher/ }).click();
  await page.getByRole("switch", { name: "High contrast" }).click();
  await page.keyboard.press("Escape");
  for (const h of [
    "#/",
    "#/classes",
    "#/learning/saved",
    "#/activity",
    "#/behaviors",
    "#/activities",
  ]) {
    await page.goto(`/${h}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
    await expectNoSeriousViolations(page);
  }
});

test("new class: counts under 3 are saved as 'a few' and never shown as numbers", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/classes/new");
  await page.getByLabel("Class name").fill("Friday readers");
  await page.getByLabel("Number of readers (optional)").fill("2");
  await page.getByLabel("English learners").check();
  await page.getByLabel("How many: English learners (optional)").fill("1");
  await page.getByRole("button", { name: "Create class" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Friday readers");
  await page.goto("/#/classes");
  const card = page.getByRole("article").filter({ hasText: "Friday readers" });
  await expect(card).toContainText("A few readers");
  await expect(card).toContainText("A few english learners");
  await expect(card).not.toContainText(/\b[12] (readers|english learners)/i);
});

// ---- browser review fixes -----------------------------------------------------------------------
test("a question with a name: the address, history and title never hold it; the page shows the redacted question", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/");
  const urls: string[] = [];
  page.on("framenavigated", (f) => urls.push(f.url()));
  await page.getByLabel("Or write your own question").fill("Maria in my class can't blend sounds");
  await page.getByLabel("Or write your own question").press("Enter"); // Enter submits, not only the arrow
  await expect(page).toHaveURL(/#\/ask\?r=[a-z0-9]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("[PERSON] in my class");
  await expect(page.getByText("Maria")).toHaveCount(0);
  expect(await page.title()).not.toContain("Maria");
  expect(page.url()).not.toMatch(/Maria|blend|class/i);
  // nothing the browser keeps (history entries, session/local storage) holds the name
  const kept = await page.evaluate(() =>
    JSON.stringify([
      window.history.length,
      { ...window.localStorage },
      { ...window.sessionStorage },
      document.title,
      location.href,
    ]),
  );
  expect(kept).not.toContain("Maria");
  for (const u of urls) expect(u).not.toContain("Maria");
});

test("an old link with ?q= is cleaned out of the address and not used", async ({ page }) => {
  await fast(page);
  await page.goto("/#/ask?q=Maria%20can't%20blend");
  await expect(page.getByText(/questions are not kept in the address bar/)).toBeVisible();
  await expect(page).toHaveURL(/#\/ask\?note=privacy$/);
  await expect(page.getByText("Maria")).toHaveCount(0);
});

test("reloading an answer asks again instead of keeping the words", async ({ page }) => {
  await fast(page);
  await askQuestion(page, "How do I teach blending?");
  await expect(page.getByRole("heading", { name: "Research says" })).toBeVisible();
  await page.reload();
  await expect(page.getByText(/questions are not kept in the address bar/)).toBeVisible();
});

test("the claims show once: one short paragraph with numbered sources, no repeated text", async ({
  page,
}) => {
  await fast(page);
  await askQuestion(page, "My kids know letter sounds but can't read words");
  const card = page.locator('[aria-labelledby="research-says"]');
  // One paragraph, not a list and not a second copy of the same sentences.
  await expect(card.locator("> p")).toHaveCount(1);
  await expect(card.locator("ul > li")).toHaveCount(0);
  const spans = await card.locator("> p > span").allInnerTexts();
  expect(spans.length).toBeGreaterThan(0);
  expect(new Set(spans).size).toBe(spans.length);
  // Every claim carries a numbered source button.
  await expect(
    card
      .locator("> p")
      .getByRole("button", { name: /^Source \d+:/ })
      .first(),
  ).toBeVisible();
});

test("a quote-only claim carries a short credit; the sources panel has the full one and a fair type", async ({
  page,
}) => {
  await fast(page);
  await askQuestion(page, "Are decodable books better");
  const claim = page.locator('[aria-labelledby="research-says"] > p > span').last();
  await expect(claim).toContainText("(Hiebert, 2024)");
  await expect(claim).not.toContainText("The Reading Teacher");
  await claim.getByRole("button", { name: /^Source 3:/ }).click();
  const panel = page.getByRole("dialog", { name: "Sources" });
  await expect(panel).toContainText("Hiebert, E. H. (2024). Enhancing Opportunities");
  await expect(panel).toContainText("practice article");
  await expect(panel).not.toContainText("single study");
});

test("a refusal shows a refusal badge, not an evidence label", async ({ page }) => {
  await fast(page);
  await askQuestion(page, "How do I grow tomatoes");
  await expect(page.getByTestId("refusal-badge")).toContainText("Not answered");
  await expect(page.getByText("No research found")).toHaveCount(0);
});

test("lesson planner: a failed build shows the message and gives the button back", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/plans/new");
  await page.getByLabel("Skill or topic").fill("unsupported-topic");
  const build = page.getByRole("button", { name: "Build this lesson" });
  await build.click();
  await expect(page.getByRole("alert")).toContainText("did not find research");
  await expect(build).toBeEnabled();
  await expect(page.getByText("Looking through the approved research…")).toHaveCount(0);
});

test("Home greets the teacher by first name", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await expect(page.getByText(/Welcome back, Demo/)).toBeVisible();
});

test("Home loading placeholders are announced and pass the accessibility check", async ({
  page,
}) => {
  await slow(page);
  await page.goto("/#/");
  await expect(page.getByRole("status", { name: /^Loading/ }).first()).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("the logo and app icons are linked in the page head", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await expect(page.locator('link[rel="icon"][href="/favicon.svg"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
  for (const f of ["/favicon.svg", "/apple-touch-icon.png", "/icon-512.png", "/site.webmanifest"]) {
    const r = await page.request.get(f);
    expect(r.ok(), f).toBe(true);
  }
});
