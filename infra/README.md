# Reading Helper — Infrastructure

CDK (Python) stack for the full AWS deployment.  `cdk synth` → CloudFormation, `cdk deploy` → live.

**Do not `cdk deploy` without reading the steps below and getting team approval.**

---

## What gets created

| Resource | Spec | ~Monthly cost |
|---|---|---|
| VPC (us-east-2) | 2 AZs, private + isolated subnets, no NAT Gateway | $0 |
| VPC endpoints | bedrock-runtime, secretsmanager, S3 gateway | ~$15 |
| RDS PostgreSQL 16 | db.t4g.micro, 20 GB gp3, single-AZ, pgvector | ~$15 |
| ECR repository | `sor-api` | <$1 |
| App Runner | 0.5 vCPU / 1 GB, auto-scale to zero | ~$5 |
| Cognito user pool | invite-only, MFA optional | $0 |
| S3 + CloudFront | Static web frontend | ~$1 |
| Secrets Manager | 2 secrets (DB, app) | ~$1 |
| Bedrock (Sonnet 4.5) | 200 Q/day × 30 days × $0.014/Q | ~$84 |
| **Total** | | **~$120/mo** |

---

## Prerequisites

1. **AWS login**: `aws sso login --profile sor-dev`
2. **CDK bootstrap** (one time per account/region): `npx cdk bootstrap aws://<ACCOUNT_ID>/us-east-2 --profile sor-dev`
3. **Docker** running (needed to build the API container)
4. **npm** (for `npx cdk`)

---

## Step-by-step deploy

> Run every command from the `infra/` directory unless stated otherwise.

### 1. Set up the Python environment

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Review what will be created

```bash
npx cdk diff --profile sor-dev
```

This shows every resource that will be added.  No charges until step 4.

### 3. Bootstrap CDK (one time only)

```bash
npx cdk bootstrap aws://$(aws sts get-caller-identity --profile sor-dev --query Account --output text)/us-east-2 --profile sor-dev
```

### 4. Deploy the stack

```bash
npx cdk deploy --profile sor-dev
```

Type `y` when asked to confirm IAM changes.  Takes about 15 minutes.

Copy the **Outputs** shown at the end — you need them in the next steps:
- `ApiRepoUri`  — ECR image address
- `ApiServiceUrl` — App Runner URL
- `WebBucketName` — S3 bucket name
- `WebUrl` — CloudFront URL for teachers
- `UserPoolId`, `UserPoolClientId` — Cognito IDs
- `DbSecretArn`, `AppSecretArn` — Secrets Manager ARNs

### 5. Push the API container

> From the repo root (not `infra/`):

```bash
aws ecr get-login-password --region us-east-2 --profile sor-dev | \
  docker login --username AWS --password-stdin <ApiRepoUri>

docker build -t sor-api ./api
docker tag sor-api:latest <ApiRepoUri>:latest
docker push <ApiRepoUri>:latest
```

App Runner auto-deploys when a new image is pushed.

### 6. Set runtime secrets

Open AWS Console → Secrets Manager → `sor/app` → **Edit secret value**.

Set these key/value pairs:

| Key | Value |
|---|---|
| `JWT_SECRET` | A random 32-character string (run: `python3 -c "import secrets; print(secrets.token_hex(32))"`) |
| `GUARDRAIL_ID` | Your Bedrock Guardrail ID (or leave empty to skip) |
| `COGNITO_USER_POOL_ID` | From the CDK output `UserPoolId` |
| `COGNITO_CLIENT_ID` | From the CDK output `UserPoolClientId` |

### 7. Load the research library

> From the repo root:

```bash
make library-import
```

This loads the approved sources and passages into the database.

### 8. Load the web app

> From the repo root:

```bash
cd web && npm run build
aws s3 sync dist/ s3://<WebBucketName>/ --delete --profile sor-dev
aws cloudfront create-invalidation \
  --distribution-id <DISTRIBUTION_ID> \
  --paths "/*" --profile sor-dev
```

(The distribution ID is in the CDK output `WebUrl`; also visible in CloudFront console.)

### 9. Set the VITE_API_URL

Before building the web app, set the API URL:

```bash
VITE_API_URL=https://<ApiServiceUrl> VITE_API_MODE=real npm run build
```

### 10. Create the first admin user

```bash
aws cognito-idp admin-create-user \
  --user-pool-id <UserPoolId> \
  --username viktoriia.lavrentiv@usm.edu \
  --user-attributes Name=email,Value=viktoriia.lavrentiv@usm.edu \
  --temporary-password "ChangeMe123!" \
  --profile sor-dev
```

Sign in at `<WebUrl>` with the temporary password, then change it.

---

## Teardown (destroy everything)

> This deletes the database and all data.  Back up first with `make library-export`.

```bash
npx cdk destroy --profile sor-dev
```

RDS, the ECR repo, the KMS keys, and the Cognito user pool have `RemovalPolicy.RETAIN` — they
survive `cdk destroy` so you don't accidentally lose data.  Delete them manually in the console
if you really want them gone.

---

## Why App Runner, not ECS Fargate

App Runner requires far less operational work: no cluster, no task definitions, no ALB, no capacity
providers.  Built-in blue-green deploys, HTTPS, auto-scaling to zero.  For a pilot with one team
and fewer than 500 teachers the simplicity trade-off is easy.  Migrate to ECS Fargate if you need
fine-grained VPC routing, spot instances, or multiple services.

## No NAT Gateway

The approved stack forbids NAT Gateways (cost: ~$32/mo each).  Instead, App Runner talks to
Bedrock and Secrets Manager through VPC interface endpoints.  RDS is in isolated subnets
(no internet at all).  If you add any new AWS service call, check that a VPC endpoint exists for
it in us-east-2 or add one to `sor/stack.py`.
