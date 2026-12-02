# Reading Helper — Runbook

Operations reference for whoever is on call. Region **us-east-1**, account `328238828710`. Each section says what to do, in order.

Two AWS profiles:
- `sor-admin` (role `msaih_IsbAdminsPS`): **infrastructure only** (CDK, IAM/OIDC role, budgets). Never used by the app.
- `sor-dev` (role `msaih_IsbUsersPS`): day-to-day reads, logs, model checks.

Never modify the two Hub stacks (`StackSet-Isb-...-SandboxAccountResources`, `StackSet-StorefrontModelBoundary`).

---

## Deploy (normal)

Every push to `main` that passes CI builds the API image, pushes it to ECR, uploads the web build to S3, invalidates
CloudFront, runs database migrations as a one-off Fargate task, then rolls the API service. Watch the **Deploy**
workflow in GitHub Actions. Re-run by hand:

```bash
gh workflow run deploy.yml && gh run watch
```

## Update the infrastructure (CDK)

```bash
cd infra && source .venv/bin/activate
npx aws-cdk@2 diff   --profile sor-admin     # read it; check the monthly cost impact
npx aws-cdk@2 deploy --profile sor-admin -c api_desired_count=1 --require-approval never
```

Pass `-c api_desired_count=1` every time (the default is 0). Caps: `-c daily_model_call_cap=500 -c daily_speech_char_cap=100000`.

---

## First deploy (already done on 2026-12-02; kept for rebuilding)

1. Create the private S3 bucket `sor-cdk-assets-328238828710-us-east-1` (block public access, AES-256, TLS only).
2. `cdk deploy ... -c api_desired_count=0` (the ECR repo is empty, so no task yet). Save outputs with `--outputs-file`.
3. Build and push the image (linux/amd64):
   ```bash
   REPO=<ApiRepoUri output>
   aws ecr get-login-password --region us-east-1 --profile sor-admin | docker login --username AWS --password-stdin "${REPO%%/*}"
   docker buildx build --platform linux/amd64 -f api/Dockerfile -t "$REPO:latest" --push .
   ```
4. Run migrations and seeds as one-off tasks (the database has no public address, so nothing connects from a laptop):
   ```bash
   scripts/ecs-task.sh migrate                        # alembic upgrade head
   scripts/ecs-task.sh seed                           # myths + Mississippi standards
   aws s3 cp data/local/library.sql s3://sor-cdk-assets-328238828710-us-east-1/imports/library.sql --profile sor-admin
   scripts/ecs-task.sh library-import                 # licensed text: private bucket only, never git or the image
   ```
5. Deploy again with `-c api_desired_count=1`.
6. Create the admin: a Cognito user in the `admin` group plus the app-side row (see "Add an admin account").
7. GitHub → Settings → Secrets and variables → Actions:

   | Secret | Source |
   |---|---|
   | `AWS_DEPLOY_ROLE_ARN` | the GitHub OIDC role (see below) |
   | `API_URL` | the `WebUrl` output (one origin serves web and API) |
   | `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID` | outputs `UserPoolId`, `UserPoolClientId` |
   | `WEB_BUCKET_NAME`, `CF_DISTRIBUTION_ID` | outputs `WebBucketName`, `CloudFrontDistributionId` |
   | `ECS_CLUSTER`, `ECS_SERVICE`, `MIGRATE_TASK_DEF`, `TASK_SUBNET`, `TASK_SG` | outputs `ClusterName`, `ApiServiceName`, `MigrateTaskDefinition`, `TaskSubnetId`, `TaskSecurityGroupId` |

   Then set the repository **variable** `DEPLOY_ENABLED=true`.

**GitHub OIDC role** `sor-github-deploy` (defined in `infra/sor/stack.py`, so it is rebuilt with the stack): trusts
`token.actions.githubusercontent.com` (audience `sts.amazonaws.com`) for this repository's `main` branch and `production`
environment. The repository issues *immutable* subjects (`repo:<owner>@<id>/<repo>@<id>:...`), so the trust uses those ids;
`gh api repos/<owner>/<repo>/actions/oidc/customization/sub` shows the prefix if the repo is ever re-created.
Permissions: ECR pull+push on `sor-api`; read/write on the web bucket; `cloudfront:CreateInvalidation`; `ecs:RunTask` for the
`sor-migrate` and `sor-api` task definitions on the `sor` cluster; `ecs:UpdateService`/`DescribeServices`/`DescribeTasks`;
`iam:PassRole` on the task and execution roles only.

---

## Add an admin account

Sign-in is Cognito. An admin is a Cognito user in group `admin` **and** a row in the app's `users` table.

```bash
POOL=<UserPoolId>; EMAIL=person@example.org
aws cognito-idp admin-create-user --user-pool-id $POOL --username $EMAIL --message-action SUPPRESS \
  --user-attributes Name=email,Value=$EMAIL Name=email_verified,Value=true --profile sor-admin
aws cognito-idp admin-set-user-password --user-pool-id $POOL --username $EMAIL --password '<generated>' --permanent --profile sor-admin
aws cognito-idp admin-add-user-to-group --user-pool-id $POOL --username $EMAIL --group-name admin --profile sor-admin
SUB=$(aws cognito-idp admin-get-user --user-pool-id $POOL --username $EMAIL --profile sor-admin \
  --query "UserAttributes[?Name=='sub'].Value" --output text)
scripts/ecs-task.sh create-admin --email $EMAIL --name "Full Name" --district "District" --cognito-sub $SUB
```

Generate the password locally, keep it in an ignored file (`data/local/launch/`), and change it after the first sign-in.
Teachers are added from the admin panel (`/admin/accounts`).

---

## Run a one-off command in the live environment

`scripts/ecs-task.sh <migrate|seed|library-import|create-admin ...>` starts a Fargate task from the API image, waits,
prints the exit code and the log lines. The task uses the private subnet and the task security group (outputs above).

## Roll back

- **Web:** `git revert HEAD --no-edit && git push` (the deploy workflow ships the previous build).
- **API:** ECR keeps image tags by commit SHA. Point the service at an older tag:
  ```bash
  aws ecs register-task-definition ... # or: redeploy an older commit with the Deploy workflow
  aws ecs update-service --cluster sor --service sor-api --force-new-deployment --profile sor-admin
  ```
  The deployment circuit breaker already rolls back a task that never becomes healthy.

## Rotate secrets

- **Database password:** `aws secretsmanager rotate-secret --secret-id sor/db-credentials`, then
  `aws ecs update-service --cluster sor --service sor-api --force-new-deployment` (tasks read it at start).
- **App secrets** (`sor/app`, for future keys such as the Bedrock Guardrail id): `aws secretsmanager update-secret ...`, then redeploy as above.

## Read logs

```bash
aws logs tail /sor/api --follow --profile sor-dev                       # API and one-off tasks
aws logs tail /aws/rds/instance/sor/postgresql --follow --profile sor-dev
```

Application query log: `SELECT ts, feature, redacted_question, latency_ms, verifier_result FROM query_log ORDER BY ts DESC LIMIT 50;`
(run it as a one-off task; there is no public database address).

## Check costs

Cost Explorer in the console, or `aws ce get-cost-and-usage --time-period Start=$(date -u +%Y-%m-01),End=$(date -u +%Y-%m-%d) --granularity MONTHLY --metrics BlendedCost --profile sor-dev`.
Budget alerts at $100, $250, $500 go to viktoriia.lavrentiv@usm.edu. Expected: ~$101/month infrastructure + model usage
(~$84 at 200 questions/day). Hard stops in the app: `DAILY_MODEL_CALL_CAP` (500) and `DAILY_SPEECH_CHAR_CAP` (100,000 characters).
Save money while idle: `aws ecs update-service --cluster sor --service sor-api --desired-count 0` (about -$18/month).

## Shut down

```bash
cd infra && npx aws-cdk@2 destroy --profile sor-admin
```

Removes compute, network, load balancer, CloudFront and endpoints. **Retained** (RemovalPolicy.RETAIN): RDS, KMS keys,
Cognito pool, ECR repo, web bucket, log groups. Export the library first (`make library-export`) and delete the retained
resources by hand only when you are sure.

## If the sandbox is wiped

The Innovation Sandbox lease can end and AWS Nuke deletes everything. Everything is rebuilt from git: this runbook's
"First deploy" section, plus the research library from a private backup of `data/local/library.sql`.
