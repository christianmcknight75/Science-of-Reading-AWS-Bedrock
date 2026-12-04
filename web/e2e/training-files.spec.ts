import { expect, test } from "@playwright/test";
import { askQuestion, expectNoSeriousViolations, expectTargets, fast } from "./helpers";

// A teacher adds her own training files; a related question shows them as a separate kind of
// source, "From your training", never as research.

const HANDOUT = {
  name: "sh-digraph-handout.txt",
  mimeType: "text/plain",
  buffer: Buffer.from("Two letters, s and h, work together to make one sound, /sh/."),
};

test("upload a training file, ask a related question, see it as her own training, remove it", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/learning/trainings");
  await page.getByRole("button", { name: "Add a training" }).click();
  await page.getByLabel("Name of the training").fill("Phonics with the district");
  await page.getByLabel("When").fill("Fall 2025");
  await expect(page.getByText("We keep the text, not the file.").first()).toBeVisible();
  await page.getByLabel("Training files (optional)").setInputFiles(HANDOUT);
  await expectTargets(page);
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Add training", exact: true }).click();

  const card = page.getByRole("article").filter({ hasText: "Phonics with the district" });
  await expect(card.getByText("sh-digraph-handout.txt")).toBeVisible();
  await expect(card.getByText(/1 page · added /)).toBeVisible();
  await expectNoSeriousViolations(page);

  await askQuestion(page, "My kids know letter sounds but can't read words. How do I teach sh?");
  const own = page.getByRole("group", { name: "From your training" });
  await expect(own).toBeVisible();
  await expect(own).toContainText("not from research");
  await expect(page.getByRole("heading", { name: "Research says" })).toBeVisible();
  await own.getByRole("button", { name: /Source 3/ }).click();
  const panel = page.getByRole("dialog", { name: "Sources" });
  await expect(panel.getByText("From your training: Phonics with the district")).toBeVisible();
  await expect(panel.getByText(/Your file: sh-digraph-handout\.txt/)).toBeVisible();
  const ownCard = panel.getByRole("listitem").filter({ hasText: "Your file:" });
  await expect(ownCard.getByRole("link")).toHaveCount(0); // no external link on her own file
  await expect(panel.getByRole("link")).toHaveCount(2); // the two research sources keep theirs
  await expectNoSeriousViolations(page);
  await page.keyboard.press("Escape");

  await page.goto("/#/learning/trainings");
  page.once("dialog", (d) => d.dismiss()); // cancel keeps the file
  await card.getByRole("button", { name: /Remove sh-digraph-handout\.txt/ }).click();
  await expect(card.getByText("sh-digraph-handout.txt")).toBeVisible();
  page.once("dialog", (d) => d.accept());
  await card.getByRole("button", { name: /Remove sh-digraph-handout\.txt/ }).click();
  await expect(card.getByText("No files added yet.")).toBeVisible();
});

test("files can be added to an existing training, and wrong types are refused", async ({
  page,
}) => {
  await fast(page);
  await page.goto("/#/learning/trainings");
  const card = page
    .getByRole("article")
    .filter({ hasText: "Structured literacy for small groups" });
  await card.getByLabel("Add training files").setInputFiles({
    name: "slides.exe",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("MZ"),
  });
  await card.getByRole("button", { name: "Upload files" }).click();
  await expect(card.getByText(/please use a PDF, a Word/)).toBeVisible();
  await card.getByLabel("Add training files").setInputFiles(HANDOUT);
  await card.getByRole("button", { name: "Upload files" }).click();
  await expect(card.getByText("sh-digraph-handout.txt")).toBeVisible();
});
