# Reading Helper public showcase

The showcase uses a separate Supabase Free project, Render Hobby workspace with a Static Site and Free Web Service, and an unbilled Gemini Developer API project. Use fictional classroom examples and an approved showcase research library. These instructions assume PowerShell, Git, Python 3.12, uv, PostgreSQL client tools including psql, and a recent Node 22 release.

## 1. Check the branch and create the database

1. Run `git branch --show-current` at the repository root. Continue only if it prints `free-deployment`. Review the local changes before committing or publishing that branch. This branch must exist on the connected Git host before Render can deploy it.
2. In [Supabase](https://supabase.com/dashboard), create a new **Free** project solely for the showcase. Save its database password in your password manager. Keep the existing AWS and production accounts out of this setup.
3. In **Project Settings ? Data API**, disable the Data API. The browser uses Supabase Auth directly and reaches application tables only through FastAPI. In **Database ? Extensions**, enable **vector**. In **Database ? Settings**, enable **Enforce SSL on incoming connections**, then download the CA certificate. Keep the certificate in an ignored local directory such as `data/local`.
4. In **Connect**, select **Session pooler** (port 5432). Copy its host and project ref. In **Project Settings ? API Keys**, copy the **publishable** key (`sb_publishable_?`) and your project URL (`https://PROJECTREF.supabase.co`). Keep secret and service-role keys out of this app.
5. In a fresh PowerShell at the repository root, set the values below. The password prompt takes the **new Supabase** database password. Replace the CA filename with the file downloaded in step 3.

   ```powershell
   $ref = 'PROJECTREF'
   $pooler = 'POOLER_HOST'
   $ca = [Uri]::EscapeDataString((Resolve-Path 'data/local/supabase-ca.crt').Path)
   $dbPassword = [Net.NetworkCredential]::new('', (Read-Host 'New Supabase database password' -AsSecureString)).Password
   $encoded = [Uri]::EscapeDataString($dbPassword)
   $env:DATABASE_URL = "postgresql://postgres.${ref}:${encoded}@${pooler}:5432/postgres?sslmode=verify-full&sslrootcert=${ca}&connect_timeout=5"
   Remove-Variable dbPassword,encoded
   $env:AUTH_MODE = 'supabase'
   $env:LLM_MODE = 'gemini'
   $env:SUPABASE_URL = "https://${ref}.supabase.co"
   $env:SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_REPLACE'
   $env:QA_ENABLED = 'false'
   Set-Location api
   uv sync --locked
   uv run --locked alembic upgrade head
   uv run --locked python -m app.seed myths
   Set-Location ..
   ```

6. Create a separate database login in the **showcase** project. The following command prompts for the project database password. At the psql prompt create the role, then set a new strong password when prompted.

   ```powershell
   $env:PGSSLROOTCERT = (Resolve-Path 'data/local/supabase-ca.crt').Path
   psql "host=$pooler port=5432 dbname=postgres user=postgres.$ref sslmode=verify-full" -W
   ```

   ```sql
   CREATE ROLE showcase_api LOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION;
   \password showcase_api
   \i scripts/showcase_permissions.sql
   \q
   ```

   Supply the role password only to the API. Keep the owner connection for migrations, approved imports and administration. After future migrations rerun the permissions script as the owner. Existing endpoints scope data to the authenticated Supabase user UUID. This uses application authorization and the Data API is disabled. It does not use per-user PostgreSQL RLS. Treat the server role as privileged application access across users.

   [Supabase connection and pooler setup](https://supabase.com/docs/guides/database/connecting-to-postgres) ? [TLS setup](https://supabase.com/docs/guides/platform/ssl-enforcement)

## 2. Configure signup and recovery

1. In **Authentication ? Sign In / Providers**, enable Email and new user signup, enable **Confirm email**, keep anonymous sign-ins off, and set the minimum password length to 12. Keep other providers disabled. In **Authentication ? URL Configuration**, set **Site URL** to the actual Render Static Site HTTPS origin once assigned. For local testing you can use `http://localhost:5173`.
2. In **Authentication ? Emails ? Templates**, replace the **Confirm signup** and **Reset password** template bodies with the HTML below. The app accepts codes on its own pages and does not read credentials from redirect URLs.

   ```html
   <p>Your Reading Helper verification code is <strong>{{ .Token }}</strong>.</p>
   <p>Enter it on the page where you requested it.</p>
   ```

3. In **Authentication ? Emails ? SMTP Settings**, configure a team-approved SMTP service with a verified sender. Enter the host, port, username, password, and sender from the provider. Use a free allowance with a hard limit and no overage billing. Supabase's built-in mail only delivers to project team members and is capped at two emails per hour. Full public registration and recovery require custom SMTP. Keep Auth email and verification rate limits low enough to fit that allowance. SMTP receives email addresses and message content.
4. Use a team address for setup. After registering, verifying and signing in once, locate its UUID in **Authentication ? Users**. In the showcase SQL Editor run the following using that exact UUID. The API takes roles from the application database. User-editable Supabase metadata grants no privileges.

   ```sql
   UPDATE public.users SET role = 'admin'
   WHERE user_id = '00000000-0000-0000-0000-000000000000'::uuid;
   ```

   To remove admin access, set `role = 'teacher'` for that UUID. To block API access, set `status = 'disabled'` and disable the user in Supabase Auth. An out-of-band Supabase logout or password reset revokes refresh sessions. Issued access tokens may live until expiry. The in-app logout also asks the API to revoke the access token it used.

   [Supabase Auth testing limits](https://supabase.com/docs/guides/auth/testing-auth-flows) ? [Custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) ? [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates)

## 3. Import the approved research library

Obtain explicit team authorization for each source, covering public display of stored passages, hosting on Supabase, and any provider processing planned for Gemini. Pilot approval, an open license label, and a quote-only designation each require separate review for this use. Free Gemini may use submitted prompts and retrieved passages to improve products. Use a clean, independently prepared showcase corpus. This procedure only reads the local file you supply and writes to the new showcase project.

1. Ask the library reviewer for a reviewed local-only export containing only cleared sources and their matching passages, with license metadata, rating verification and page labels intact. A reviewer can run `make library-export` against a dedicated local development database populated only with the cleared corpus. Use `BAAI/bge-small-en-v1.5` with 384 dimensions and the existing ingestion defaults. Keep the reviewed artifact at `data/local/library.sql` and confirm it is a library-only export using the `library_export` staging schema. Keep it out of Git and out of Render builds. Leave the library empty if approval is pending.
2. Match the dump's pgvector type schema to the showcase project. In the Supabase SQL Editor run the following and note the result (typically `extensions`).

   ```sql
   SELECT extnamespace::regnamespace::text AS vector_schema FROM pg_extension WHERE extname = 'vector';
   ```

   If it returns `extensions` and the dump declares `embedding public.vector(384)`, create a separate local copy with just the type declaration adjusted. This leaves all data unchanged.

   ```powershell
   $libraryDump = Get-Content -Raw -Encoding utf8 'data/local/library.sql'
   $adjusted = $libraryDump -creplace '(?m)^(    embedding )public[.]vector[(]384[)](?=,?\s*$)', '${1}extensions.vector(384)'
   $dest = Join-Path (Get-Location).Path 'data/local/library-showcase.sql'
   [IO.File]::WriteAllText($dest, $adjusted, [Text.UTF8Encoding]::new($false))
   Remove-Variable libraryDump,adjusted
   ```

   Open the owner psql session from section 1. Paste these commands, using `library-showcase.sql` if you made that copy.

   ```sql
   \set ON_ERROR_STOP on
   \i data/local/library.sql
   SET search_path TO public, extensions;
   SELECT source_id, status, curation_status FROM library_export.sources ORDER BY source_id;
   SELECT count(*) FILTER (WHERE embedding IS NULL) AS missing,
          count(*) FILTER (WHERE embedding IS NOT NULL AND vector_dims(embedding) <> 384) AS wrong_size
   FROM library_export.passages;
   ```

   Compare every result against the approval record. Verify the embedding provenance as dimension alone cannot distinguish models. If the contents pass review, run the merge below. Otherwise remove the staging schema in this dedicated project and correct the local export before retrying.

   ```sql
   \i scripts/library_upsert.sql
   SELECT count(*) FROM public.retrievable_passages;
   \q
   ```

3. If embeddings are missing, use `uv run --locked sor-ingest embed --embedder local` from `ingest` with the showcase owner DATABASE_URL. If embeddings came from another model or a stub, rebuild a complete approved export locally with the existing BGE model before importing. Run the retrieval eval with the approved corpus and review relevant hits and abstentions for representative grade-level questions. The existing similarity threshold stays at 0.62. A smaller corpus can still require recalibration. Never use the live AWS eval target.

## 4. Deploy from the reviewed branch

1. After approving and publishing only `free-deployment`, open Render in a separate **Hobby** workspace. Use **New ? Blueprint**, connect the repository and select **free-deployment** and `render.yaml`. The Blueprint has both services and disables automatic deploys. Verify the backend is **Free** and the frontend is **Static** before applying. If service names are taken, create both manually using the settings below.
2. For the Web Service use Docker with context at the repo root and Dockerfile `api/Dockerfile.showcase`. Health check is `/readyz`. The image starts one Uvicorn worker on Render's `PORT`. Set backend values from `api/.env.showcase.example`. In **Environment ? Secret Files** create `supabase-ca.crt` containing the CA certificate. Set DATABASE_URL to the **showcase_api** Session pooler URI using its own URL-encoded password and `sslmode=verify-full&sslrootcert=/etc/secrets/supabase-ca.crt&connect_timeout=5`. Use the static site's HTTPS origin for CORS_ORIGINS with no trailing slash. If the Blueprint prompts before assigning URLs, use the expected service names as the initial onrender.com subdomains, then update the values to match the actual URLs. Start with both AI switches off and the Gemini key absent.
3. For the Static Site use root directory `web`, build command `npm ci && npm run build`, publish directory `dist`, Node 22.22.0, and a rewrite from `/*` to `/index.html`. Set `VITE_API_URL` to the Web Service's HTTPS origin with no trailing slash. Fill the other values from `web/.env.showcase.example`. Rebuild the Static Site when changing Vite settings. Use the assigned site origin in Supabase and the backend CORS list. Keep real API mode selected.
4. Check `https://YOUR-API.onrender.com/readyz` for HTTP 200, then `/health` for database status and library count. An empty library is marked degraded at `/health`. One isolated browser profile should register and verify a new address, then sign in, create a fictional class and sign out. Verify that the old bearer token is denied by the API. In a second profile, repeat with a different user and confirm the other user's class, plans, saved answers and history are inaccessible even when their URLs are known. Check that a signed-in teacher cannot use admin endpoints and that cross-origin requests from an unlisted origin lack CORS access. Test password recovery using a different address from the first signup if your email rate limit requires it.

   [Render Blueprint reference](https://render.com/docs/blueprint-spec) ? [Render Free service limits](https://render.com/docs/free)

## 5. Activate Gemini after approval

1. In [Google AI Studio](https://aistudio.google.com/apikey), create a dedicated **Free tier** project and API key. Verify that the project has no linked Cloud Billing account and has a nonzero quota for `gemini-3.5-flash-lite` in [AI Studio rate limits](https://aistudio.google.com/rate-limit). Restrict the key to the Gemini API. Keep it in the Web Service's secret environment only. If the project has no free quota, leave AI off.
2. After reviewing Google terms, receiving approval for the corpus and synthetic prompt policy, and passing the hosted memory check below, set `GEMINI_API_KEY`, `SHOWCASE_AI_DATA_APPROVED=true` and `QA_ENABLED=true` on the API. Keep the local UTC daily cap at or below the project's actual request allowance. A single question or plan can spend multiple calls on generation, verification and repairs. The API reserves each provider request atomically in PostgreSQL and keeps the reservation even if the request fails. There is also a per-process per-user minute limit. When a quota is exhausted, the engine returns its existing unavailable or safe fallback response. There are no background calls, paid fallback providers, external search tools or automatic Gemini retries.
3. Smoke test one fictional question with a known approved passage. Confirm that the browser shows progress and then a verified response with a supporting excerpt and correct citation. Repeat for a lesson plan, a story and an out-of-scope question. Review fail-closed behavior using a temporarily low cap with an isolated test project, or a quota-error test double. Restore the chosen cap, and leave `QA_ENABLED=false` if quality or memory checks fail.

   [Gemini model pricing and data-use table](https://ai.google.dev/gemini-api/docs/pricing) ? [Gemini terms](https://ai.google.dev/gemini-api/terms) ? [Safety settings](https://ai.google.dev/gemini-api/docs/safety-settings)

## Local verification

Use a dedicated local PostgreSQL with pgvector for automated Python tests. Apply migrations to the local database first. Keep external keys out of that terminal. The showcase browser test uses mocked network requests. The production browser build may issue a bundle-size warning. Run `npm audit` and `uv audit --locked --no-dev --python-version 3.12 --python-platform linux` to check dependency advisories.

```powershell
Set-Location api
uv run --locked pytest -q
uv run --locked ruff check app tests/test_showcase.py
uv run --locked mypy app tests/test_showcase.py
Set-Location ../web
npm ci
npm run build
npm run lint
npx playwright install chromium
npx playwright test -c playwright.showcase.config.ts
```

For a local browser session using the dedicated hosted showcase Auth project, set the backend values from the example in a shell with the runtime connection URL and the downloaded CA file, and leave AI off. In `api`, run `uv run --locked uvicorn app.showcase:app --port 8000`. Copy `web/.env.showcase.example` to `web/.env.local`, fill in the same Supabase URL and publishable key, then run `npm run dev` from `web`. Open http://localhost:5173. Remove the local override before running the regular mock-mode frontend suite.

## Feature differences and operational limits

- The teacher UI, core class and lesson workflows, history, retrieval pipeline, evidence gates and citation verification reuse the existing application. The invite pages are replaced by public email-code registration and recovery. Access-request administration is unnecessary for showcase signups. Account and history records are independent from the AWS pilot. Browse and citation coverage depend on the cleared library.
- The ask stream sends progress updates and then a verified result. Gemini runs structured generation before citation verification, so raw model tokens are not sent to the browser. Gemini uses structured output and explicit harm filters alongside the app's local redaction and scope rules. Bedrock Guardrails are provider-specific and absent in Gemini mode. Presidio is best effort and can miss identifying details. Only enter fictional classroom examples. Supabase stores account email and the application stores teacher work and redacted analytics. Establish a showcase deletion and retention process before a public launch.
- Classroom Word-template uploads are disabled to avoid accepting potentially private documents and exposing public file parsing on the small instance. Built-in templates and existing lesson export remain. AWS Polly and microphone input are disabled. Browser read-aloud uses an English voice reported as local by the device, when available. Device voices and pronunciation vary.
- FastEmbed uses CPU ONNX Runtime and the existing BGE model. The image downloads the model at build time, uses one inference thread, and starts one API worker. The startup warms one Presidio/spaCy instance and one embedding instance before serving requests. Four sync worker threads and a server concurrency limit reduce overlapping allocations. The free service provides 512 MB and 0.1 CPU. Verify cold startup and peak memory in Render Metrics while running representative Q&A, lesson and concurrent requests. Preserve both privacy and retrieval checks if further changes are needed. If the service exceeds the limit, leave it offline until a measured optimization fits. Use `docker build -f api/Dockerfile.showcase -t reading-helper-showcase .` locally to verify the image on Linux. A Windows smoke run measured about 126 MiB after API imports, 215 MiB after Presidio/spaCy and 354 MiB after a 384-dimension BGE query. A local Ubuntu 24.04 / Python 3.12 smoke run peaked at about 399 MiB RSS while warming both models, checking readiness and CORS, and redacting and embedding test text. Hosted startup time and peak memory during concurrent traffic still require measurement.
- Render may sleep after 15 minutes, cold starts can be slow, and free instance hours, build minutes and bandwidth have workspace limits. External database and Gemini traffic also consumes egress. Use a workspace with no paid services or payment method where available, and confirm the workspace's billing and suspension behavior. Supabase Free projects can pause and have database, Auth and egress quotas. SMTP and Gemini limits vary by project and location. Use each provider's dashboard to confirm free eligibility and usage; keep paid upgrades and automatic overage billing off.
- Set `QA_ENABLED=false` to stop live model requests. To close public enrollment, disable signups in Supabase; disable existing users separately if needed. When finished with the owner session, run `Remove-Item Env:DATABASE_URL` or close the shell. Do not reuse its DATABASE_URL for local automated tests.
