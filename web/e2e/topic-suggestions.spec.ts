import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, expectNoSeriousViolations, fast } from "./helpers";

test("topic suggestions support keyboard selection and custom text", async ({ page }) => {
  await fast(page);
  await page.goto("/#/");
  await page.getByRole("button", { name: "Planning a lesson" }).click();
  await page.getByRole("button", { name: "Another topic…" }).click();
  const input = page.getByRole("combobox", { name: "Your topic" });
  await input.focus();
  const options = page.getByRole("listbox", { name: "Suggested topics" });
  await expect(options).toBeVisible();
  await expectNoSeriousViolations(page);
  if (process.env.CAPTURE_TOPIC === "1") {
    await page.screenshot({ path: "/private/tmp/owl-topic-menu.png", fullPage: true });
  }
  await input.fill("vowel teams");
  await expect(options.getByRole("option").first()).toContainText(/vowel teams/i);
  await input.press("ArrowDown");
  await expect(options.getByRole("option").first()).toHaveAttribute("aria-selected", "true");
  await input.press("Enter");
  await expect(options).toHaveCount(0);
  await expect(input).toHaveValue(/vowel teams/i);
  await input.fill("my custom phonics topic");
  await expect(options).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "How do I plan a my custom phonics topic lesson?" }),
  ).toBeVisible();
});

test("topic suggestions fit a narrow screen and can be clicked", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await fast(page);
  await page.goto("/#/");
  await page.getByRole("button", { name: "Planning a lesson" }).click();
  await page.getByRole("button", { name: "Another topic…" }).click();
  const input = page.getByRole("combobox", { name: "Your topic" });
  await input.focus();
  const option = page
    .getByRole("listbox", { name: "Suggested topics" })
    .getByRole("option")
    .first();
  const topic = await option.innerText();
  await option.click();
  await expect(input).toHaveValue(topic);
  await expectNoHorizontalScroll(page);
});
