# ADR 0009: the app's own sign-in, with a signing key from Secrets Manager

Date: 2026-12-03. Status: accepted (Viktoriia, in chat).

## Context
The web app signs in through the API (`/api/auth/sign-in`, invite-only accounts, scrypt password hashes, lockout, revocable
RS256 tokens). The Cognito hand-over planned for "Phase 5" was never built into the web app, and with `AUTH_MODE=cognito`
the API's own sign-in is switched off, so nobody could sign in on the live site. Cognito mode would also need another VPC
endpoint (about $7/month) just to fetch signing keys.

## Decision
- The deployed stack runs `AUTH_MODE=local`: the app's own sign-in. Sign-in does not depend on Cognito. The Cognito user pool
  stays in the stack, unused (it costs nothing) and can be removed later.
- **The token signing key is a fresh RSA key in Secrets Manager** (`sor/auth-signing-key`, encrypted with the stack's KMS key).
  `scripts/signing-key.sh create|rotate` pipes `openssl` straight into Secrets Manager: the key is never on disk, in git, in the
  image or in logs. The API reads it once at start.
- **No fallback.** The stack sets `AUTH_REQUIRE_MANAGED_KEY=true`. With it the API refuses to start if the secret is missing,
  unreadable or not an RSA key, and refuses `AUTH_MODE=dev`. The dev key file and the generated key exist for local development only.
  The fake model is also refused under this setting.
- **Sign-in limits stay:** 5 failures in 15 minutes lock out the email and the address (in memory, one task). The address is the
  real client's: the API takes it from `X-Forwarded-For`, counting two trusted hops from the right (`TRUSTED_PROXY_HOPS=1`:
  CloudFront's VPC origin and the ALB each append one entry), so users do not share the load balancer's address and a spoofed
  header cannot pick the key.
- **Tokens:** RS256 only, 60 minutes, no refresh token, `jti` revoked on sign-out and on password change, kept in `sessionStorage`
  (gone when the tab closes). HTTPS only: CloudFront redirects HTTP, sets HSTS, and the API behavior accepts HTTPS only.
- **Temporary passwords:** `python -m app.ops set-password` stores a password from a precomputed scrypt hash (so the password never
  appears in the task command, ECS API or CloudTrail) and sets `users.must_change_password`. While it is set, the API answers 403
  everywhere except `/api/auth/me`, sign-out and `/api/auth/change-password`, and the web app shows only "Choose a new password".
  A wrong current password on that endpoint counts toward the same lockout and answers 400 (a 401 would look like an expired session).

## Consequences
- Rotating the key signs everyone out (they sign in again). Do it after any suspected exposure.
- Rate-limit counters live in the task's memory: a restart clears them, and a second task would have its own. Fine for one task;
  move them to the database before scaling out.
- There is no password-reset email yet: an administrator sets a temporary password. MFA is not available with this sign-in.
- Going back to Cognito later means building its sign-in in the web app and adding a `cognito-idp` VPC endpoint.
