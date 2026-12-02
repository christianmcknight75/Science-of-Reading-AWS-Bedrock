import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousViolations } from "../e2e/helpers";

// Real mode against a local API with the stand-in model (LLM_MODE=fake): no mock data, no AWS.
// Serial: the first test makes a teacher through the invite loop; the rest sign in as that teacher
// and use each screen of the 2026-11-29 redesign against the real API.
const API = process.env.REAL_API ?? "http://localhost:8001";
const ADMIN = process.env.REAL_ADMIN_EMAIL ?? "real.admin@example.org";
const ADMIN_PW = process.env.REAL_ADMIN_PASSWORD ?? "";
const TEACHER = `real.teacher.${Date.now()}@example.org`;
const TEACHER_PW = "a-long-local-test-password";
const CLASS_NAME = `Real vowel crew ${Date.now() % 100000}`;

test.skip(!ADMIN_PW, "set REAL_ADMIN_PASSWORD (see playwright.real.config.ts)");
test.describe.configure({ mode: "serial" });

type Call = { url: string; method: string; auth?: string; body?: string };
function record(page: Page): Call[] {
  const calls: Call[] = [];
  page.on("request", (r) => {
    if (r.url().startsWith(API))
      calls.push({
        url: r.url().replace(API, ""),
        method: r.method(),
        auth: r.headers()["authorization"],
        body: r.postData() ?? undefined,
      });
  });
  return calls;
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto("/#/signin");
  await page.getByLabel("School email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}
async function signInTeacher(page: Page) {
  await signIn(page, TEACHER, TEACHER_PW);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
}
async function signOutViaMenu(page: Page, name: RegExp) {
  await page.getByRole("button", { name }).click();
  const out = page.waitForResponse((r) => r.url().includes("/api/auth/sign-out"));
  await page.getByRole("button", { name: "Sign out" }).click();
  await out;
}

test("invite loop: request, admin approves, teacher sets a password; a teacher cannot open Admin", async ({
  page,
}) => {
  const calls = record(page);
  await page.goto("/#/request-access");
  await page.getByLabel("First name").fill("Real");
  await page.getByLabel("Last name").fill("Teacher");
  await page.getByLabel("School email").fill(TEACHER);
  await page.getByLabel("District", { exact: true }).fill("Local Elementary");
  await page.getByLabel("Your role").selectOption("Reading coach or interventionist");
  await page.getByLabel(/I understand Reading Helper gives advisory drafts/).check();
  await page.getByRole("button", { name: "Send request" }).click();
  await expect(page).toHaveURL(/request-received/);
  const req = calls.find((c) => c.url === "/api/auth/request-access")!;
  expect(JSON.parse(req.body!)).toMatchObject({
    district: "Local Elementary",
    job_role: "Reading coach or interventionist",
  });

  await signIn(page, ADMIN, ADMIN_PW);
  await page.getByRole("link", { name: "Admin" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Admin");
  await expect(page.getByRole("heading", { name: "Source review queue" })).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.getByRole("tab", { name: "Access requests" }).click();
  await expect(page.getByText(/Local Elementary/).first()).toBeVisible();
  await page
    .getByRole("listitem")
    .filter({ hasText: TEACHER })
    .getByRole("button", { name: "Approve Real Teacher" })
    .click();
  const note = await page.getByRole("status").filter({ hasText: "Invite code:" }).textContent();
  const code = /Invite code: (\S+)\./.exec(note ?? "")?.[1];
  expect(code).toBeTruthy();
  const adminCalls = calls.filter((c) => c.url.includes("/admin/"));
  expect(adminCalls.length).toBeGreaterThan(1);
  expect(adminCalls.every((c) => c.auth?.startsWith("Bearer "))).toBe(true);
  await signOutViaMenu(page, /Real Admin/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Welcome back");

  await page.getByRole("link", { name: "I have an invite code" }).click();
  await expect(async () => {
    await page.getByLabel("School email address").fill(TEACHER);
    await page.getByLabel("Invite code").fill(code!);
    await page.getByLabel("New password").fill(TEACHER_PW);
    // the form can lose what was typed once, right after a real sign-out: check all three
    await expect(page.getByLabel("School email address")).toHaveValue(TEACHER);
    await expect(page.getByLabel("Invite code")).toHaveValue(code!);
    await expect(page.getByLabel("New password")).toHaveValue(TEACHER_PW);
  }).toPass({ timeout: 10_000 });
  await page.getByRole("button", { name: "Set password and sign in" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Let’s find what you need");
  await expectNoSeriousViolations(page);
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.goto("/#/admin");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("don't have access");
});

test("set-up: a name is refused, the helper's name and colour are saved to the account", async ({
  page,
}) => {
  await signInTeacher(page);
  await page.goto("/#/setup");
  await page.getByRole("button", { name: "Your helper" }).click(); // a new account starts at step 1
  await page.getByLabel("Name", { exact: true }).fill("Jamal");
  await page.getByRole("button", { name: "Next: your classes" }).click();
  await expect(page.getByRole("alert")).toContainText(/names/i); // the server's 422
  await page.getByLabel("Name", { exact: true }).fill("Hoot");
  await page.getByRole("radio", { name: "Plum" }).check({ force: true });
  await page.getByRole("button", { name: "Next: your classes" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Let’s find what you need");
  // a fresh sign-in still has them: they live on the account, not the device
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await signInTeacher(page);
  await expect(page.getByTestId("mascot").first()).toHaveAttribute("data-helper-color", "plum");
  await expectNoSeriousViolations(page);
});

test("My classes: a name is refused; counts under 3 show as 'a few'; a plan with Say this cards and a jump list", async ({
  page,
}) => {
  const calls = record(page);
  await signInTeacher(page);
  await page.goto("/#/classes/new");
  await page.getByLabel("Class name").fill("Jamal's group");
  await page.getByRole("button", { name: "Create class" }).click();
  await expect(page.getByText(/leave out names of children/).first()).toBeVisible();
  await page.getByLabel("Class name").fill(CLASS_NAME);
  await page.getByLabel("Number of readers (optional)").fill("2");
  await page.getByLabel(/Vowel teams/).check();
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Create class" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(CLASS_NAME);
  expect(calls.some((c) => c.url.startsWith("/api/classes") && c.method === "POST")).toBe(true);

  await page.goto("/#/classes");
  const card = page.getByRole("article").filter({ hasText: CLASS_NAME });
  await expect(card).toContainText("A few readers");
  await expect(card).not.toContainText(/\b[12] readers/i);

  await page.getByRole("link", { name: CLASS_NAME }).first().click();
  await page.getByRole("link", { name: "New lesson for this class" }).click();
  await page.getByRole("button", { name: "Build this lesson" }).click();
  await expect(page.getByText(new RegExp(`Built from ${CLASS_NAME}`))).toBeVisible({
    timeout: 60_000,
  });
  await expect(page.getByText(/\[Fake model\]/).first()).toBeVisible();
  await expect(page.getByText("Research says").first()).toBeVisible();
  // from the real API: a script on timed steps only, never inside a research block
  await expect(page.getByText("Say this", { exact: true }).first()).toBeVisible();
  await expect(page.locator(".bg-info-bg").getByText("Say this")).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Sections in your template" })).toBeVisible();
  const chip = page
    .getByRole("region", { name: "Sections in your template" })
    .getByRole("button")
    .first();
  await chip.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("h3:focus")).toHaveCount(1);
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Save plan" }).click();
  await expect(page.getByText(new RegExp(`Saved to ${CLASS_NAME}`)).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lesson design check" })).toBeVisible();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save to Word" }).click();
  expect((await download).suggestedFilename()).toMatch(/lesson-plan-\d+\.docx/);
});

test("class activity and the board: every word is checked by the server", async ({ page }) => {
  await signInTeacher(page);
  // the class list loads right after signing in, with no page refresh
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: CLASS_NAME })).toBeVisible();
  await page.goto("/#/activities");
  await page.getByRole("button", { name: "Build the activity" }).click();
  await expect(page.getByText(/Words to call/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText(/\[Fake model\]/).first()).toBeVisible();
  await expect(page.getByText("Every word checked")).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.getByRole("button", { name: "Show on the class board" }).click();
  await page.getByRole("button", { name: /Start the board/ }).click();
  await expectNoSeriousViolations(page);
});

test("reading behaviors: ranked results from the real API", async ({ page }) => {
  await signInTeacher(page);
  await page.goto("/#/behaviors");
  await page.getByText("A small group").click();
  await page.getByRole("button", { name: /Looked at the picture/ }).click();
  await page.getByRole("button", { name: "Show me what to try" }).click();
  await expect(page.getByText("Start here")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/not a diagnosis/)).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("ask, save, and My learning: saved answers, trainings, the research library", async ({
  page,
}) => {
  const calls = record(page);
  await signInTeacher(page);
  await page.goto("/#/ask");
  await page.locator("#ask-here").fill("How do I teach kindergartners to blend sounds?");
  await page.locator("#ask-here").press("Enter");
  await expect(page.getByText(/\[Fake model\]/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("button", { name: /^Source 1:/ }).first()).toBeVisible();
  await page.getByRole("button", { name: "It worked" }).click();
  await expect
    .poll(() => calls.find((c) => c.url === "/api/feedback")?.body)
    .toMatch(/"query_id":\d+/);
  await page.getByRole("button", { name: "Save to a class" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to a class" });
  await dialog.getByLabel("Which class?").selectOption({ label: `${CLASS_NAME}, grade 2` });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText(new RegExp(`Saved to ${CLASS_NAME}`))).toBeVisible();

  await page.goto("/#/learning/saved");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("My learning");
  await expect(page.getByText(/blend/i).first()).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.goto("/#/learning/trainings");
  await expect(page.getByText(/never reported to anyone/)).toBeVisible();
  await expectNoSeriousViolations(page);
  await page.goto("/#/learning/library");
  await expect(page.getByText(/approved sources/).first()).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("privacy: a student's name is redacted; not in the address, the history, the title or the page", async ({
  page,
}) => {
  const calls = record(page);
  await signInTeacher(page);
  const seen: string[] = [];
  page.on("framenavigated", (f) => seen.push(f.url()));
  await page.goto("/#/");
  const box = page.getByLabel("Or write your own question");
  await box.fill("Maria in my class can't blend sounds");
  await box.press("Enter"); // Enter submits
  await expect(page).toHaveURL(/#\/ask\?r=[a-z0-9]+$/);
  await expect(page.getByText(/\[Fake model\]/).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("heading", { level: 1 })).not.toContainText("Maria");
  await expect(page.getByText("Maria")).toHaveCount(0);
  expect(await page.title()).not.toContain("Maria");
  for (const u of [page.url(), ...seen]) expect(u).not.toContain("Maria");
  // what the server sent back is the redacted question
  const answer = await page.evaluate(() => document.querySelector("h1")?.textContent ?? "");
  expect(answer).toMatch(/\[PERSON\]/);
  const ask = calls.find((c) => c.url === "/api/ask-stream")!;
  expect(ask.url).not.toContain("Maria"); // the address of the request has no question text
  // saving it keeps the redacted title only
  await page.getByRole("button", { name: "Save to a class" }).click();
  const dialog = page.getByRole("dialog", { name: "Save to a class" });
  await dialog.getByLabel("Which class?").selectOption({ label: `${CLASS_NAME}, grade 2` });
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await page.goto("/#/learning/saved");
  await expect(page.getByText("Maria")).toHaveCount(0);
});

test("check what I wrote: a name is refused by the server; a plan gets notes, not a score", async ({
  page,
}) => {
  await signInTeacher(page);
  await page.goto("/#/plans/check");
  const box = page.getByLabel("Your lesson plan");
  await box.fill("Objective: Students will read 8 of 10 words.\nJamal reads first.");
  await page.getByRole("button", { name: "Check my plan" }).click();
  await expect(page.getByText(/leave out names/).first()).toBeVisible();
  await box.fill(
    "Objective: Students will read 8 of 10 words with 80% accuracy.\nStandard RF.2.3\nResearch shows blending helps.",
  );
  await page.getByRole("button", { name: "Check my plan" }).click();
  await expect(page.getByRole("heading", { name: "Lesson design check" })).toBeVisible();
  await expect(page.getByText(/does not rate you/)).toBeVisible();
  await expectNoSeriousViolations(page);
});

test("real mode says nothing about examples, samples, mocks, fakes, demos or prototypes", async ({
  page,
}) => {
  const banned = /\b(examples?|samples?|mock|fake|demo|prototypes?)\b/i;
  for (const hash of ["#/signin", "#/request-access", "#/forgot-password"]) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await page.locator("body").innerText(), hash).not.toMatch(banned);
  }
  await signInTeacher(page);
  for (const hash of [
    "#/",
    "#/plans",
    "#/plans/new",
    "#/activities",
    "#/classes",
    "#/classes/new",
    "#/behaviors",
    "#/settings",
    "#/activity",
  ]) {
    await page.goto(`/${hash}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(await page.locator("body").innerText(), hash).not.toMatch(banned);
  }
  // the API's own wording too
  for (const path of ["/api/grades", "/api/library/updated"]) {
    const r = await page.request.get(`${API}${path}`, {
      headers: {
        Authorization: `Bearer ${await page.evaluate(() => window.sessionStorage.getItem("rh-token"))}`,
      },
    });
    expect(await r.text(), path).not.toMatch(banned);
  }
});

test("one disclaimer in the footer, and the research library date comes from the API", async ({
  page,
}) => {
  const DISCLAIMER =
    "Reading Helper gives research-based ideas. It doesn't evaluate teachers or students, and it never stores student names or work.";
  await page.goto("/#/signin");
  await expect(page.getByText(DISCLAIMER)).toHaveCount(1);
  await expect(page.getByText(/Content last updated/)).toHaveCount(0);
  const r = await page.request.get(`${API}/api/library/updated`);
  const { research_updated } = await r.json();
  if (research_updated) {
    await expect(page.getByTestId("research-updated")).toContainText("Research library updated");
  } else {
    await expect(page.getByTestId("research-updated")).toHaveCount(0);
  }
});

test("an administrator changes their own name and district; a teacher has no such form", async ({
  page,
}) => {
  await signIn(page, ADMIN, ADMIN_PW);
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
  await page.goto("/#/settings");
  const district = page.getByRole("textbox", { name: "District" });
  await district.fill("Mississippi Department of Education");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
  const token = await page.evaluate(() => window.sessionStorage.getItem("rh-token"));
  const me = await page.request.get(`${API}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect((await me.json()).district).toBe("Mississippi Department of Education");
  await page.evaluate(() => window.sessionStorage.clear());
  await page.reload();
  await signInTeacher(page);
  await page.goto("/#/settings");
  await expect(page.getByRole("heading", { name: "Your name and district" })).toHaveCount(0);
});

test("listen to this answer: the natural voice is off in practice mode, so the browser voice is used", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    (window as unknown as { __spoken: string[] }).__spoken = spoken;
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: {
        getVoices: () => [{ name: "Ava (Premium)", lang: "en-US", localService: true }],
        speak: (u: { voice?: { name: string } }) => spoken.push(u.voice?.name ?? "default"),
        cancel: () => undefined,
        pause: () => undefined,
        resume: () => undefined,
      },
    });
    (window as unknown as { SpeechSynthesisUtterance: unknown }).SpeechSynthesisUtterance =
      function (this: Record<string, unknown>, text: string) {
        this.text = text;
      };
  });
  const calls = record(page);
  await signInTeacher(page);
  await page.goto("/#/ask");
  const box = page.locator("#ask-here");
  await box.fill("How do I teach blending to kindergartners?");
  await box.press("Enter");
  await page.getByRole("button", { name: "Listen to this answer" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __spoken: string[] }).__spoken))
    .toEqual(["Ava (Premium)"]);
  const speech = calls.find((c) => c.url === "/api/speech");
  expect(speech?.auth).toMatch(/^Bearer /);
});

test("your activity: counts only, for this teacher; every call carried the token; sign-out ends the session", async ({
  page,
}) => {
  const calls = record(page);
  await signInTeacher(page);
  await page.goto("/#/activity");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/20\d\d/);
  await expect(page.getByText(/questions asked this month/).first()).toBeVisible();
  await expect(page.locator("figure p.sr-only").first()).toContainText("By week:");
  await expectNoSeriousViolations(page);
  const token = await page.evaluate(() => window.sessionStorage.getItem("rh-token"));
  expect(token).toBeTruthy();
  // the footer date is public (it is only a date), so it is sent on the sign-in page without a token
  const apiCalls = calls.filter(
    (c) =>
      c.url.startsWith("/api/") && !c.url.includes("/auth/") && c.url !== "/api/library/updated",
  );
  expect(apiCalls.length).toBeGreaterThan(0);
  expect(apiCalls.every((c) => c.auth?.startsWith("Bearer "))).toBe(true);
  await signOutViaMenu(page, /Real Teacher/);
  const me = await page.request.get(`${API}/api/auth/me`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  expect(me.status()).toBe(401);
});
