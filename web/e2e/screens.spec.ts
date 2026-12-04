import { expect, test } from "@playwright/test";
import {
  expectFooter,
  expectNoHorizontalScroll,
  expectNoSeriousViolations,
  expectTargets,
  askQuestion,
  fast,
  slow,
} from "./helpers";

// Every screen: heading, footer, 0 serious/critical axe issues, 48px targets, no sideways scroll.
const SCREENS: { name: string; hash: string; h1: string | RegExp; ask?: string }[] = [
  { name: "Home", hash: "#/", h1: "Let’s find what you need" },
  { name: "Set-up", hash: "#/setup", h1: "Give your helper a name" },
  { name: "My learning: saved answers", hash: "#/learning/saved", h1: "My learning" },
  { name: "My learning: trainings", hash: "#/learning/trainings", h1: "My learning" },
  { name: "My learning: research library", hash: "#/learning/library", h1: "My learning" },
  { name: "Your activity", hash: "#/activity", h1: /20\d\d/ },
  { name: "Reading behaviors", hash: "#/behaviors", h1: "What are they doing when they read?" },
  { name: "Classroom activities", hash: "#/activities", h1: "Build a class activity" },
  { name: "Check what I wrote", hash: "#/plans/check", h1: "Check what I wrote" },
  { name: "My classes", hash: "#/classes", h1: "My classes" },
  { name: "New class", hash: "#/classes/new", h1: "New class" },
  { name: "Class page", hash: "#/classes/1", h1: "Grade 2 Homeroom" },
  { name: "Lesson plan", hash: "#/plans/1", h1: /Vowel teams ee and ea/ },
  { name: "Lesson plans", hash: "#/plans", h1: "Lesson plans" },
  { name: "Plan a lesson", hash: "#/plans/new?group=1", h1: "Plan a lesson" },
  { name: "Saved story", hash: "#/saved/11", h1: /Rain on the Train/ },
  { name: "Why is a kid stuck?", hash: "#/teaching/stuck", h1: "Why is a kid stuck?" },
  { name: "My training", hash: "#/training", h1: "Turn your training into practice" },
  { name: "Training topic", hash: "#/training/topic/segmenting", h1: "Breaking words into sounds" },
  { name: "1-minute refreshers", hash: "#/training/refreshers", h1: "Grow at your own pace" },
  { name: "Text size & read aloud", hash: "#/settings", h1: "Text size and read aloud" },
  { name: "Make a story", hash: "#/teaching/story", h1: "Make a story they can read" },
  {
    name: "Make a story for a group",
    hash: "#/teaching/story?group=1",
    h1: "Make a story they can read",
  },
  {
    name: "Answer",
    hash: "#/ask",
    ask: "My kids know letter sounds but can't read words",
    h1: /letter sounds/,
  },
  {
    name: "Answer: no research",
    hash: "#/ask",
    ask: "How do I grow tomatoes",
    h1: /find research/,
  },
  {
    name: "Answer: out of scope",
    hash: "#/ask",
    ask: "Should I retain a student",
    h1: /outside/,
  },
  {
    name: "Answer: mixed evidence",
    hash: "#/ask",
    ask: "Are decodable books better",
    h1: /decodable/,
  },
];

for (const s of SCREENS) {
  test(`${s.name}: accessible, has footer, targets >= 48px`, async ({ page }) => {
    await fast(page);
    if (s.ask) await askQuestion(page, s.ask);
    else await page.goto(`/${s.hash}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(s.h1);
    await expectFooter(page);
    await expectNoSeriousViolations(page);
    await expectTargets(page);
    await expectNoHorizontalScroll(page);
  });
}

test("Behavior and Progress are off: not in the navigation, not on Home", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Behavior", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /progress/i })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Behavior" })).toHaveCount(0);
});

test("Home: Ask goes to the answer screen", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await page
    .getByLabel("Or write your own question")
    .fill("My kids know letter sounds but can't read words");
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page).toHaveURL(/#\/ask\?r=[a-z0-9]+$/);
});

test("skip link moves focus to the main content", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("main")).toBeFocused();
});

const ASK = "My kids know letter sounds but can't read words";

test("Answer: evidence label comes first, then Research says and Idea for your class", async ({
  page,
}) => {
  await fast(page);
  await askQuestion(page, ASK);
  const label = page.getByTestId("evidence-label");
  await expect(label).toContainText("Very sure");
  // The label is the first thing inside the answer, before any answer text.
  const first = await page.evaluate(() => {
    const l = document.querySelector('[data-testid="evidence-label"]')!;
    const text = document.querySelector('[aria-labelledby="research-says"] > p')!;
    return !!(l.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(first).toBe(true);
  await expect(page.getByRole("heading", { name: "Research says" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Idea for your class" })).toBeVisible();
  await expect(
    page
      .getByText("Example answer")
      .or(page.getByText("Example", { exact: true }))
      .first(),
  ).toBeVisible();
});

test("Answer: a numbered citation opens the sources panel with the passage and a link to the original", async ({
  page,
}) => {
  await fast(page);
  await askQuestion(page, ASK);
  await page
    .getByRole("button", { name: /^Source 1:/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Sources" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(/page \d/)).toHaveCount(0);
  await expect(dialog.getByText(/Open a source to read the full original/)).toBeVisible();
  const original = dialog.getByRole("link", {
    name: /Foundational Skills.*\(opens in a new tab\)/,
  });
  await expect(original).toHaveAttribute("href", "https://ies.ed.gov/ncee/wwc/PracticeGuide/21");
  await expect(original).toHaveAttribute("target", "_blank");
  await expect(original).toHaveAttribute("rel", /noopener/);
  await expect(dialog.locator("mark").first()).toContainText(
    "begin with words of two or three sounds",
  );
  await expectNoSeriousViolations(page);
  await expectTargets(page);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("button", { name: /^Source 1:/ }).first()).toBeFocused();
});

test("Loading state is calm, announced, and accessible", async ({ page }) => {
  await slow(page);
  await askQuestion(page, ASK);
  const status = page.getByRole("status").filter({ hasText: "Reading your question" });
  await expect(status).toBeVisible();
  await expect(status).toContainText("checked against a source");
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("No-research state is honest and offers what we can help with", async ({ page }) => {
  await fast(page);
  await askQuestion(page, "How do I grow tomatoes");
  await expect(page.getByTestId("refusal-badge")).toContainText("Not answered");
  await expect(page.getByText(/won.t guess/)).toBeVisible();
  await expect(page.getByText(/I can help with research on phonemic awareness/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Research says" })).toHaveCount(0);
});

test("Service switched off shows a clear error with a retry", async ({ page }) => {
  await fast(page);
  await askQuestion(page, "unavailable-test");
  await expect(page.getByRole("alert")).toContainText("switched off");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("Answer: feedback buttons report their state and Save to a class works", async ({ page }) => {
  await fast(page);
  await askQuestion(page, ASK);
  const worked = page.getByRole("button", { name: "It worked" });
  await worked.click();
  await expect(worked).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/Thanks\./)).toBeVisible();
  await page.getByRole("button", { name: "Save to a class" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to a class" });
  await dialog.getByLabel("Which class?").selectOption({ label: "Grade 1 Period 3, grade 1" });
  await expectNoSeriousViolations(page);
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved to Grade 1 Period 3.")).toBeVisible();
});

test("No research: worried Wren, topics we cover, tips", async ({ page }) => {
  await fast(page);
  await askQuestion(page, "Should I teach cursive");
  await expect(page.getByTestId("refusal-badge")).toContainText("Not answered");
  await expect(page.getByRole("link", { name: "Teaching phonemic awareness" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Ask a different way" })).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("Make a story: turning a sound off flags words and blocks printing", async ({ page }) => {
  await fast(page);
  await page.goto("/#/teaching/story");
  await expect(page.getByText("Every word checked")).toBeVisible();
  await expect(page.getByTestId("story").locator('[data-status="unknown"]')).toHaveCount(0);
  await expect(page.getByTestId("story")).toContainText("tricky word, teach first");
  const sh = page.getByRole("button", { name: "sh", exact: true });
  await expect(sh).toHaveAttribute("aria-pressed", "true");
  await sh.click();
  await expect(sh).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByTestId("story").locator('[data-status="unknown"]').first()).toBeVisible();
  await expect(page.getByText(/need a new sound|needs a new sound/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Print this story" })).toBeDisabled();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("Make a story: a group fills in the sounds and the story can be saved to it", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/teaching/story");
  await page.getByLabel("For class").selectOption({ label: "Grade 2 Homeroom, grade 2" });
  await expect(page.getByText(/filled in from this class/)).toBeVisible();
  await expect(page.getByRole("button", { name: "ee", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.getByRole("button", { name: "Make a new story" }).click();
  await expect(page.getByText("Every word checked")).toBeVisible();
  await page.getByRole("button", { name: "Save to Grade 2 Homeroom" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved to Grade 2 Homeroom.")).toBeVisible();
  await page.goto("/#/classes/1");
  await expect(page.getByRole("link", { name: /Story/ }).first()).toBeVisible();
});

test("My classes: pick the class in use, counts under 3 are never shown, no student names", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/classes");
  const main = page.getByRole("main");
  await expect(main.getByRole("heading", { name: /Grade 2 Homeroom/ })).toBeVisible();
  await expect(main.getByText("Answers use this class")).toBeVisible();
  await expect(main.getByText("Reading 9:15–10:30")).toBeVisible();
  await expect(
    main.getByText("4 english learners").or(main.getByText("4 English learners")),
  ).toBeVisible();
  // the seed holds "2 reading well above" and "1 one-to-one aide": both must read "a few", never 2 or 1
  await expect(main.getByText("A few reading well above")).toBeVisible();
  await expect(main.getByText("A few one-to-one aide")).toBeVisible();
  await expect(main.getByText(/\b[12] (reading well above|one-to-one aide)/i)).toHaveCount(0);
  await expect(main.getByText(/No student names, scores or records are stored/)).toBeVisible();
  await main.getByRole("button", { name: "Use this class" }).first().click();
  await expect(main.getByText("Answers use this class")).toHaveCount(1);
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("New class: topics follow the grade, a name is refused, a good group is created", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/classes/new");
  await page.getByText("Vowel teams (ee, ea, ai, oa)").waitFor();
  await page.getByLabel("Class name").fill("Jamal's group");
  await page.getByRole("button", { name: "Create class" }).click();
  await expect(page.getByText(/leave out names of children/).first()).toBeVisible();
  await page.getByLabel("Class name").fill("Thursday readers");
  await page.getByRole("radio", { name: "Grade 1" }).check({ force: true });
  await expect(page.getByText("Short vowels")).toBeVisible();
  await page.getByLabel(/Digraphs/).check();
  await expect(
    page.getByRole("region", { name: "Preview" }).or(page.getByLabel("Preview")),
  ).toContainText("Thursday readers");
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Create class" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Thursday readers");
  await expect(
    page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: /Thursday readers/ }),
  ).toBeVisible();
});

test("Class page: suggested next lesson, outcomes, skills, tabs work by keyboard", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/classes/1");
  await expect(page.getByText("Suggested next lesson")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Vowel teams (ee, ea, ai, oa)" })).toBeVisible();
  await expect(page.getByText(/worked on/)).toBeVisible();
  const tab = page.getByRole("tab", { name: "Everything" });
  await tab.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Plans" })).toBeFocused();
  await expect(page.getByRole("tab", { name: "Plans" })).toHaveAttribute("aria-selected", "true");
  await expect(
    page.getByRole("tabpanel").getByRole("link", { name: /Rain on the Train/ }),
  ).toHaveCount(0);
  await page.getByLabel(/How did .r-controlled ar and or, grade 2. go\?/).selectOption("worked");
  await page.getByLabel("Status of Vowel teams (ee, ea, ai, oa)").selectOption("taught");
  await expect(page.getByRole("heading", { name: /R-controlled vowels/ })).toBeVisible(); // next topic moved on
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("Plan a lesson from a group: built from, research vs suggestion, check, edit, save, tabs", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/classes/1");
  await page.getByRole("link", { name: "New lesson for this class" }).click();
  await page.getByLabel("Skill or topic").fill("vowel teams ai and ay");
  await page.getByRole("button", { name: "Whole class" }).waitFor();
  await page.getByRole("button", { name: "Tier 2 group" }).click();
  await page.getByRole("button", { name: "Students with IEPs" }).click();
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Build this lesson" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("vowel teams ai and ay");
  await expect(page.getByText(/Built from Grade 2 Homeroom/)).toBeVisible();
  await expect(page.getByText("Research says").first()).toBeVisible();
  await expect(page.getByText("Idea for your class").first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson design check" })).toBeVisible();
  // edit one step, a name is refused
  await page.getByRole("button", { name: "Edit this step" }).nth(2).click();
  await page.getByRole("textbox").fill("Jamal goes first");
  await page.getByRole("button", { name: "Save step" }).click();
  await expect(page.getByRole("alert")).toContainText("leave out names");
  await page.getByRole("textbox").fill("Students will read 8 of 10 words correctly.");
  await page.getByRole("button", { name: "Save step" }).click();
  await expect(
    page.getByRole("tabpanel").getByText("Students will read 8 of 10 words correctly."),
  ).toBeVisible();
  // versions
  const iep = page.getByRole("tab", { name: "Students with IEPs" });
  await page.getByRole("tab", { name: "Whole group" }).focus();
  await page.keyboard.press("End").catch(() => undefined);
  await iep.click();
  await expect(page.getByText("Modification")).toBeVisible();
  await expect(page.getByText("Check with the IEP team.")).toBeVisible();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
  // save: it joins the group's list
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText("Saved to Grade 2 Homeroom.").first()).toBeVisible();
  await page.getByRole("link", { name: "Grade 2 Homeroom" }).first().click();
  await expect(page.getByRole("link", { name: /vowel teams ai and ay/ })).toBeVisible();
});

test("Plan: Say this cards and the sections jump list (keyboard, empty sections named)", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/plans/1");
  // a Say this script sits inside a step, apart from the research block, with a Hear it button
  const say = page.getByText("Say this", { exact: true }).first();
  await expect(say).toBeVisible();
  await expect(page.getByRole("button", { name: "Hear it" }).first()).toBeVisible();
  await expect(page.locator(".bg-info-bg").getByText("Say this")).toHaveCount(0); // never research
  // the jump list names every section; empty ones say so in words
  const jump = page.getByRole("heading", { name: "Sections in your template" });
  await expect(jump).toBeVisible();
  const card = page.locator("section, div").filter({ has: jump }).last();
  const empty = card.getByRole("button", { name: /\(empty\)/ }).first();
  await expect(empty).toBeVisible();
  // keyboard: Enter on a chip moves focus to that section's heading
  const first = card.getByRole("button").first();
  await first.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("h3:focus")).toHaveCount(1);
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("Plan: Word export explains itself in example mode", async ({ page }) => {
  await fast(page);
  await page.goto("/#/plans/1");
  await page.getByRole("button", { name: "Save to Word" }).click();
  await expect(page.getByRole("alert")).toContainText("example mode");
});

test("Plan a lesson: no skill and no group asks for one; out of scope is refused kindly", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/plans/new");
  await page.getByRole("button", { name: "Build this lesson" }).click();
  await expect(page.getByText("Pick a skill or topic for this lesson.").first()).toBeVisible();
  await page.getByLabel("Skill or topic").fill("which tier should this child be in");
  await page.getByRole("button", { name: "Build this lesson" }).click();
  await expect(page.getByRole("alert")).toContainText("intervention team");
});

test("Search: Ctrl+K finds a group and goes to it", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.keyboard.press("Control+k");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Find a plan, story or answer").fill("period");
  await expectNoSeriousViolations(page);
  await dialog.getByRole("link", { name: /Grade 1 Period 3/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Grade 1 Period 3");
});

test("Reduced motion turns off every animation and transition", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const running = await page.evaluate(
    () =>
      [...document.querySelectorAll("*")].filter((el) => {
        const c = getComputedStyle(el);
        return c.animationName !== "none" || parseFloat(c.transitionDuration) > 0;
      }).length,
  );
  expect(running).toBe(0);
});

test("Layout: under 760px the sidebar stacks above the content", async ({ page }) => {
  await fast(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto("/#/");
  const nav = await page.getByRole("navigation", { name: "Main" }).boundingBox();
  const h1 = await page.getByRole("heading", { level: 1 }).boundingBox();
  expect(nav!.width).toBeGreaterThan(330);
  expect(h1!.y).toBeGreaterThan(nav!.y + nav!.height - 1);
  await expect(page.getByTestId("mascot").nth(1)).toBeHidden(); // the big decorative Wren hides
});

test("Why is a kid stuck: symptom chips find reasons with a citation", async ({ page }) => {
  await fast(page);
  await page.goto("/#/teaching/stuck");
  const chip = page.getByRole("button", { name: "Reads “sh” as “s”" });
  await chip.click();
  await expect(chip).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Find the skill" }).click();
  await expect(page.getByRole("heading", { name: "Likely reasons" })).toBeVisible();
  await expect(page.getByText(/Reads "sh" as just "s"/)).toBeVisible();
  await expect(page.getByText(/They are not a diagnosis/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("Why is a kid stuck: a name is refused with a plain sentence", async ({ page }) => {
  await fast(page);
  await page.goto("/#/teaching/stuck");
  await page.getByLabel("The word").fill("Jamal");
  await page.getByLabel("What they said").fill("jam");
  await page.getByRole("button", { name: "Find the skill" }).click();
  await expect(
    page.getByText("Please enter only the word and what the child said. No names."),
  ).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("Why is a kid stuck: unclear mistake is answered honestly", async ({ page }) => {
  await fast(page);
  await page.goto("/#/teaching/stuck");
  await page.getByLabel("The word").fill("cat");
  await page.getByLabel("What they said").fill("cat");
  await page.getByRole("button", { name: "Find the skill" }).click();
  await expect(page.getByText(/can't tell/i).first()).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("My training: pick a topic, choose a day, add to it, make it shorter", async ({ page }) => {
  await fast(page);
  await page.goto("/#/training");
  await page.getByRole("link", { name: /Turn into a plan.*Breaking words into sounds/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Breaking words into sounds");
  await expect(page.getByRole("heading", { name: "Research says" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Idea for your class" })).toBeVisible();
  await page.getByLabel("Tue").check();
  await page.getByRole("button", { name: "Add to Tue" }).click();
  await expect(page.getByText("Added to Tue.")).toBeVisible();
  await page.getByRole("button", { name: "Make it shorter" }).click();
  await expect(page.getByText(/Tap it out \(short\)/)).toBeVisible();
  await page.getByLabel("Only a few").check();
  await expect(page.getByText(/We don't save it/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("My training: free text finds a topic; unknown text is answered honestly", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/training");
  await page.getByLabel("Just tell us what you learned").fill("something about gardens");
  await page.getByRole("button", { name: "Find a plan" }).click();
  await expect(page.getByText(/couldn't match/)).toBeVisible();
  await page.getByLabel("Just tell us what you learned").fill("we learned digraphs");
  await page.getByRole("button", { name: "Find a plan" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Two letters, one sound");
});

test("1-minute refresher: answer reveals a cited explanation; ratings are keyboard operable", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/training/refreshers");
  await page.getByRole("button", { name: "Not true" }).click();
  await expect(page.getByText("Yes, you've got it.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Source 1:/ }).first()).toBeVisible();
  const got = page.getByRole("group", { name: "Tricky words" }).getByLabel("Got it");
  await got.focus();
  await page.keyboard.press("Space");
  await expect(got).toBeChecked();
  await expectNoSeriousViolations(page);
  await expectTargets(page);
});

test("Settings: large text and high contrast apply everywhere and stay accessible", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/settings");
  await page.getByLabel("Extra large").check();
  await page.getByLabel("High contrast").check();
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize)).toBe(
    "24px",
  );
  await expect(page.locator("html")).toHaveAttribute("data-contrast", "high");
  await expectNoSeriousViolations(page);
  await page.goto("/#/");
  await expect(page.locator("html")).toHaveAttribute("data-text-size", "xl");
  await expectNoSeriousViolations(page);
  await page.goto("/#/settings");
  await page.getByLabel("Español").check();
  await expect(page.getByText(/Spanish is coming later/)).toBeVisible();
});

test("Settings: switches are real, labelled and keyboard operable", async ({ page }) => {
  await fast(page);
  await page.goto("/#/settings");
  const sw = page.getByRole("switch", { name: "Less moving and animation" });
  await sw.focus();
  await page.keyboard.press("Space");
  await expect(sw).toBeChecked();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "reduce");
  await expectTargets(page);
});

test("Class board: projector view has 64px targets, steps through words, and a footer", async ({
  page,
}) => {
  await fast(page);
  await page.goto(
    "/#/board?mode=words&title=Robot%20Talk&group=Group%20B&skill=putting%20sounds%20together&words=sat,pin,fan",
  );
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Robot Talk");
  await expect(page.getByRole("status").filter({ hasText: "Word 1 of 3" })).toBeVisible();
  await expect(page.getByText("sat", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Show the word" }).click();
  await expect(page.getByText("sat", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Next word/ }).click();
  await expect(page.getByRole("status").filter({ hasText: "Word 2 of 3" })).toBeVisible();
  await expectFooter(page);
  await expectNoSeriousViolations(page);
  await expectTargets(page, 64);
});

// WCAG 1.4.10 Reflow: at 320px wide with the largest text, nothing scrolls sideways.
const REFLOW = [
  "#/",
  "ask:My kids know letter sounds but can't read words",
  "#/classes",
  "#/classes/1",
  "#/plans/1",
  "#/plans/new",
  "#/teaching/story",
  "#/teaching/stuck",
  "#/training",
  "#/training/topic/segmenting",
  "#/training/refreshers",
  "#/settings",
];
for (const h of REFLOW) {
  test(`reflow at 320px with extra large text: ${h}`, async ({ page }) => {
    await fast(page);
    await page.addInitScript(() =>
      window.localStorage.setItem("rh-settings", JSON.stringify({ textSize: "xl" })),
    );
    await page.setViewportSize({ width: 320, height: 640 });
    if (h.startsWith("ask:")) await askQuestion(page, h.slice(4));
    else await page.goto(`/${h}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForTimeout(300);
    await expectNoHorizontalScroll(page);
  });
}

test("Research library: titles link to the original; a source with no address stays plain text", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/learning/library");
  const nrp = page.getByRole("link", { name: /National Reading Panel.*\(opens in a new tab\)/ });
  await expect(nrp).toHaveAttribute(
    "href",
    "https://www.nichd.nih.gov/publications/pubs/nrp/smallbook",
  );
  await expect(nrp).toHaveAttribute("target", "_blank");
  await expect(page.getByRole("heading", { name: "The reading framework" })).toBeVisible();
  await expect(page.getByRole("link", { name: /The reading framework/ })).toHaveCount(0);
});
