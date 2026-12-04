import { expect, test } from "@playwright/test";
import { expectNoHorizontalScroll, fast } from "./helpers";

const screens = [
  ["home", "/#/"],
  ["class", "/#/classes/1"],
  ["class-board", "/#/board?mode=words&title=Vowel%20teams&group=Grade%202&words=rain,boat"],
  ["new-class", "/#/classes/new"],
  ["edit-class", "/#/classes/1/edit"],
  ["classes", "/#/classes"],
] as const;

for (const width of [375, 768, 1280]) {
  for (const [name, path] of screens) {
    test(`${name} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await fast(page);
      await page.goto(path);
      await expect(page.locator("main")).toBeVisible();
      if (name === "class")
        await expect(page.getByRole("heading", { name: "Grade 2 Homeroom" })).toBeVisible();
      await expectNoHorizontalScroll(page);
      if (name === "class") {
        const hero = page.locator("header.rh-hero");
        const box = await hero.boundingBox();
        const button = await hero
          .getByRole("link", { name: "New lesson for this class" })
          .boundingBox();
        expect(box && button && button.x + button.width <= box.x + box.width).toBeTruthy();
      }
      if (process.env.CAPTURE_POLISH === "1") {
        await page.screenshot({ path: `docs-screens/polish/${name}-${width}.png`, fullPage: true });
      }
    });
  }
}
