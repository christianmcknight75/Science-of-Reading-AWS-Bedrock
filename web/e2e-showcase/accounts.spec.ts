import { expect, test } from "@playwright/test";

test("signup and recovery use email codes, and the app revokes its bearer on logout", async ({
  page,
}) => {
  const email = "showcase@example.test";
  const password = "Synthetic example passphrase";
  const requests: string[] = [];
  const token = "synthetic-access-token";
  const user = { id: "showcase-user", email, aud: "authenticated" };
  const session = {
    access_token: token,
    refresh_token: "synthetic-refresh-token",
    expires_in: 3600,
    token_type: "bearer",
    user,
  };

  await page.route("https://example.supabase.co/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = {
      "access-control-allow-origin": "*",
      "access-control-allow-headers": "*",
      "access-control-allow-methods": "POST, PUT, OPTIONS",
    };
    if (request.method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers });
      return;
    }
    requests.push(path);
    if (path.endsWith("/logout")) {
      await route.fulfill({ status: 204, headers });
      return;
    }
    const json =
      path.endsWith("/token") || path.endsWith("/verify")
        ? session
        : path.endsWith("/signup") || path.endsWith("/user")
          ? { user }
          : {};
    await route.fulfill({ json, headers });
  });
  await page.route("http://localhost:5176/api/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/auth/me") {
      expect(request.headers().authorization).toBe(`Bearer ${token}`);
      await route.fulfill({
        json: {
          user_id: user.id,
          email,
          name: "Teacher",
          district: "Showcase",
          role: "teacher",
          status: "active",
        },
      });
    } else if (path === "/api/auth/sign-out") {
      expect(request.headers().authorization).toBe(`Bearer ${token}`);
      requests.push(path);
      await route.fulfill({ status: 204 });
    } else {
      await route.fulfill({ status: 503, json: { detail: "Not part of this test." } });
    }
  });

  await page.goto("/#/signin");
  await page.getByRole("link", { name: "Create a showcase account" }).click();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("New password").fill(password);
  await page.getByRole("button", { name: "Send verification code" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify email" }).click();
  await expect(page.getByText("Your email is verified.")).toBeVisible();
  await page.getByRole("link", { name: "Back to sign in" }).click();

  await page.getByRole("link", { name: "Forgot your password?" }).click();
  await expect(page.getByRole("heading", { name: "Reset your password" })).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByRole("button", { name: "Send verification code" }).click();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByLabel("New password").fill(password);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Your password was updated.")).toBeVisible();
  await page.getByRole("link", { name: "Back to sign in" }).click();
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  await page.getByLabel("Email address").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByRole("button", { name: "Teacher Showcase" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  expect(requests).toEqual([
    "/auth/v1/signup",
    "/auth/v1/verify",
    "/auth/v1/logout",
    "/auth/v1/recover",
    "/auth/v1/verify",
    "/auth/v1/user",
    "/auth/v1/logout",
    "/auth/v1/token",
    "/api/auth/sign-out",
    "/auth/v1/logout",
  ]);
});
