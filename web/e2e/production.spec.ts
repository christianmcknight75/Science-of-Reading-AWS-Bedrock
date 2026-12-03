import { expect, test } from "@playwright/test";
import { anon, asAdmin, askQuestion, expectNoSeriousViolations, fast } from "./helpers";

const DISCLAIMER =
  "Reading Helper gives research-based ideas. It doesn't evaluate teachers or students, and it never stores student names or work.";
const INVITE = "Reading Helper is available by invitation. Ask your district to request access.";

for (const [name, hash] of [
  ["sign in", "#/signin"],
  ["request access", "#/request-access"],
] as const) {
  test(`${name}: one disclaimer, the invitation wording, no "pilot"`, async ({ page }) => {
    await anon(page);
    await page.goto(`/${hash}`);
    await expect(page.getByText(DISCLAIMER)).toHaveCount(1);
    await expect(page.getByText(INVITE)).toBeVisible();
    await expect(page.getByText(/invite only|during the pilot|Advisory only/)).toHaveCount(0);
  });
}

test("the library date is on the Research library page, not in the footer", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await expect(page.getByTestId("disclaimer")).toBeVisible();
  await expect(page.getByText(/Library last updated|Research library updated/)).toHaveCount(0);
  await page.goto("/#/library");
  await expect(page.getByTestId("research-updated")).toContainText("Library last updated");
  await expect(page.getByText(/Content last updated/)).toHaveCount(0);
  await expect(page.getByText(DISCLAIMER)).toHaveCount(1);
});

test("an administrator can change their own name and district in Settings", async ({ page }) => {
  await asAdmin(page);
  await page.goto("/#/settings");
  await page.getByRole("textbox", { name: "District" }).fill("Mississippi Department of Education");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("textbox", { name: "District" })).toHaveValue(
    "Mississippi Department of Education",
  );
  await expectNoSeriousViolations(page);
});

test("a teacher does not see the name and district form", async ({ page }) => {
  await fast(page);
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { name: "Your name and district" })).toHaveCount(0);
});

test("settings lets you pick one of three voices", async ({ page }) => {
  await fast(page);
  await page.goto("/#/settings");
  const group = page.getByRole("group", { name: /Voice for/ });
  await expect(group.getByRole("radio")).toHaveCount(3);
  await group.getByRole("radio", { name: /Matthew/ }).check();
  await page.reload();
  await expect(group.getByRole("radio", { name: /Matthew/ })).toBeChecked();
});

test("listen to this answer: controls and speed, browser voice when the natural voice is off", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    const synth = {
      speaking: false,
      getVoices: () => [
        { name: "Fred", lang: "en-US", localService: true },
        { name: "Samantha (Enhanced)", lang: "en-US", localService: true },
      ],
      speak: (u: { voice?: { name: string }; rate: number; text: string }) =>
        spoken.push(`${u.voice?.name}@${u.rate}`),
      cancel: () => undefined,
      pause: () => undefined,
      resume: () => undefined,
    };
    Object.defineProperty(window, "speechSynthesis", { value: synth, configurable: true });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      function (this: Record<string, unknown>, text: string) {
        this.text = text;
      };
  });
  await fast(page);
  await askQuestion(page, "How do I teach blending?");
  await page.getByRole("button", { name: "Listen to this answer" }).click();
  // example mode has no natural voice: the best local voice is used, at 0.95, never "Fred"
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken))
    .toEqual(["Samantha (Enhanced)@0.95"]);
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  const speeds = page.getByRole("group", { name: "Listening speed" }).getByRole("button");
  await expect(speeds).toHaveText(["0.9x", "1x", "1.1x"]);
});
