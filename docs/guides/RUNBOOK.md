# Reading Helper — Runbook

Operations reference for whoever is on call. Each section says what to do, in order.

---

## Deploy (normal)

Every push to `main` that passes CI automatically builds the Docker image, uploads the web files to S3, and
invalidates CloudFront. Watch the **Deploy** workflow in GitHub Actions for status.

### Manual re-deploy

```bash
git checkout main && git pull
gh workflow run deploy.yml
```

Watch it:

```bash
gh run watch
```

---

## Update (CDK infrastructure change)

```bash
aws sso login --profile sor-dev
cd infra
pip install -r requirements.txt
cdk diff       # review changes and cost impact before proceeding
cdk deploy --profile sor-dev
```

Never run `cdk deploy` without reviewing `cdk diff` first.

---

## Run database migrations manually

Migrations run automatically in the deploy workflow. If you need to run them by hand (e.g., after a failed deploy):

```bash
# Option 1: SSH bastion (if available)
psql "$DATABASE_URL" < /dev/null   # sanity check

# Option 2: use the ECS migration task (replace ARNs from CDK outputs)
aws ecs run-task \
  --cluster <migration-cluster> \
  --task-definition <migration-task-arn> \
  --launch-type FARGATE \
  --network-configuration "awsvpcConfiguration={subnets=[<private-subnet>],securityGroups=[<api-sg>],assignPublicIp=DISABLED}" \
  --overrides '{"containerOverrides":[{"name":"api","command":["alembic","upgrade","head"]}]}'

# Option 3: run from the API container locally pointed at the live DB (careful)
DATABASE_URL="$(aws secretsmanager get-secret-value \
  --secret-id sor/db-credentials \
  --query SecretString --output text | python3 -c \
  "import sys,json; d=json.load(sys.stdin); print(f\"postgresql://{d['username']}:{d['password']}@{d['host']}:{d['port']}/{d['dbname']}\")")" \
  cd api && uv run alembic upgrade head
```

---

## Roll back

### Web frontend

The previous web build is still in git. Push a revert to `main` and the deploy workflow will roll it forward again.

```bash
git revert HEAD --no-edit
git push
```

### API image

App Runner keeps the previous image. In the AWS Console:

1. App Runner → sor-api → Deployments tab
2. Find the previous successful deployment, click **Resume** to redeploy it.

Or from the CLI (replace `<service-arn>`):

```bash
aws apprunner start-deployment --service-arn <service-arn>
```

---

## Rotate secrets

### Database password

```bash
aws secretsmanager rotate-secret --secret-id sor/db-credentials
```

RDS rotates the password automatically and updates the secret. App Runner picks up the new value on the next
restart; redeploy to apply immediately.

### App secrets (JWT_SECRET, GUARDRAIL_ID, etc.)

```bash
aws secretsmanager update-secret \
  --secret-id sor/app \
  --secret-string '{"JWT_SECRET":"<new-value>","GUARDRAIL_ID":"<id>"}'
```

Then redeploy the API:

```bash
gh workflow run deploy.yml
```

---

## Read logs

### API logs (App Runner)

```bash
aws logs tail /aws/apprunner/sor-api --follow --profile sor-dev
```

Or in the Console: CloudWatch → Log groups → `/aws/apprunner/sor-api`.

### Database logs

```bash
aws logs tail /aws/rds/instance/sor/postgresql --follow --profile sor-dev
```

### Application-level query log

```sql
-- Connect via psql (use the DB secret for credentials)
SELECT ts, feature, redacted_question, latency_ms, verifier_result
FROM query_log
ORDER BY ts DESC
LIMIT 50;
```

---

## Check costs

```bash
# This week's spend (replace ACCOUNT_ID)
aws ce get-cost-and-usage \
  --time-period Start=$(date -u +%Y-%m-01),End=$(date -u +%Y-%m-%d) \
  --granularity MONTHLY \
  --metrics BlendedCost \
  --profile sor-dev
```

Or open AWS Cost Explorer in the Console. Budget alerts fire at $100, $250, and $500/month to
viktoriia.lavrentiv@usm.edu.

Monthly estimate at idle (200 calls/day): **~$120/month**.
Daily model spend cap: 2 000 calls × ~$0.014/call = **~$28/day maximum**.

---

## Shut down

To stop all billable resources (keeps the database and S3 bucket for safety):

```bash
cd infra
cdk destroy --profile sor-dev
```

This deletes App Runner, CloudFront, the ECR repo, VPC, Cognito, and VPC endpoints.
It **retains** the RDS database and S3 bucket (both have `RemovalPolicy.RETAIN`).
To permanently delete those, go to the Console and delete them manually after confirming
the research library has been exported (`make library-export`).

---

## Add a teacher account

Accounts are invite-only. An admin creates the account in the Reading Helper admin panel
(`/admin/accounts`), or from the CLI:

```bash
cd api && uv run python -m app.users create-admin --email <email> --name "<name>"
```

The temporary password is printed once. Tell the teacher to sign in and change it immediately.

---

## Needs Viktoriia — SCP permission issue (BLOCKER for first deploy)

**What happened:** The Hub's Innovation Sandbox service control policy (SCP `p-bzauo53j`
in org `o-p1hakak5mo`) explicitly denies all CloudFormation, S3, RDS, EC2, ECS, and Cognito
operations for the `msaih_IsbUsersPS` SSO role. Only Amazon Bedrock model calls are permitted.

**What you need to do before `cdk deploy` can run:**
1. Email the USM AI Innovation Hub (or Mississippi ITS) and ask them to either:
   - Add a CloudFormation + service allowlist to the SCP for account `328238828710`, OR
   - Confirm the correct IAM role / SSO permission set that is allowed to run CloudFormation
     in this account (the current `msaih_IsbUsersPS` role cannot).
2. Once they respond, `aws sso login --profile sor-dev` and retry `cdk bootstrap` and `cdk diff`.

**Verified blocked services (tested 2026-12-02):** `cloudformation:*`, `s3:ListBuckets`,
`rds:DescribeDBInstances`, `ec2:DescribeVpcs`, `ecs:ListClusters`, `cognito-idp:ListUserPools`.
Bedrock (`bedrock:ListFoundationModels`) works correctly on the same credentials.

---

## Needs Viktoriia — first deploy checklist

Before the first `cdk deploy`, do these once (see the SCP note above first):

1. **Create the OIDC role** so GitHub Actions can deploy without long-lived keys:
   - Console → IAM → Identity providers → Add provider
   - Type: OpenID Connect, URL: `https://token.actions.githubusercontent.com`, Audience: `sts.amazonaws.com`
   - Create a role trusting that provider, condition `repo:christianmcknight75/Science-of-Reading-AWS-Bedrock:ref:refs/heads/main`
   - Attach a policy allowing: `ecr:*` on `arn:aws:ecr:us-east-2:<account>:repository/sor-api`,
     `s3:*` on the web bucket, `cloudfront:CreateInvalidation`, `ecs:RunTask` for migrations,
     `iam:PassRole` for the ECS task role, `sts:AssumeRole`
   - Save the role ARN as the `AWS_DEPLOY_ROLE_ARN` GitHub secret

2. **Bootstrap CDK** (once per account/region):
   ```bash
   aws sso login --profile sor-dev
   cd infra && cdk bootstrap --profile sor-dev
   ```

3. **Deploy the stack**:
   ```bash
   cdk diff --profile sor-dev    # review; costs ~$120/mo at idle
   cdk deploy --profile sor-dev
   ```

4. **Capture CDK outputs** and add them as GitHub secrets:
   | Secret | CDK output |
   |---|---|
   | `AWS_DEPLOY_ROLE_ARN` | (the OIDC role you created above) |
   | `API_URL` | `https://` + `ApiServiceUrl` output |
   | `COGNITO_USER_POOL_ID` | `UserPoolId` output |
   | `COGNITO_CLIENT_ID` | `UserPoolClientId` output |
   | `WEB_BUCKET_NAME` | `WebBucketName` output |
   | `CF_DISTRIBUTION_ID` | (from Console: CloudFront → Distributions) |

5. **Populate the app secrets**:
   ```bash
   JWT_SECRET=$(python3 -c "import secrets; print(secrets.token_hex(32))")
   aws secretsmanager update-secret \
     --secret-id sor/app \
     --secret-string "{\"JWT_SECRET\":\"$JWT_SECRET\"}" \
     --profile sor-dev
   ```

6. **Import the research library**:
   ```bash
   # From your local machine; needs the DB secret
   make library-import
   ```

7. **Create Viktoriia's admin account** (password is prompted, not printed — generate one first):
   ```bash
   # Generate a password, save it, then enter it at the prompt
   python3 -c "import secrets; print(secrets.token_urlsafe(20))" | tee data/local/launch/ADMIN_PASSWORD.txt
   cd api && uv run python -m app.users create-admin \
     --email viktoriia.lavrentiv@usm.edu \
     --name "Viktoriia Lavrentiv" \
     --district "USM AI Innovation Hub"
   ```
   Sign in and change the password immediately. Keep `data/local/launch/ADMIN_PASSWORD.txt` out of git.

8. **Enable the deploy workflow** — set a repository variable:
   - GitHub → Settings → Secrets and variables → Actions → Variables → New repository variable
   - Name: `DEPLOY_ENABLED`, Value: `true`

9. **Trigger the first deploy**:
   ```bash
   gh workflow run deploy.yml
   ```
   Watch it with `gh run watch`. When green, the site is live.
