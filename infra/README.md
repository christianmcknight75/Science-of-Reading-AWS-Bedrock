# Reading Helper — Infrastructure

CDK (Python) stack for the whole deployment: **us-east-1**, account `328238828710` (USM-SOR-ADA-32).
`cdk synth` → CloudFormation, `cdk deploy` → live. Why it is built this way: `docs/decisions/adr/0008-ecs-fargate-us-east-1-cli-credentials.md`.

**Never run `cdk deploy` or `cdk destroy` without reading `cdk diff` and the cost table first.**

## What gets created

```
Browser ─HTTPS─▶ CloudFront ─┬─ default ───────▶ S3 (web build)
                             └─ /api/*, /health ▶ VPC origin ▶ internal ALB ▶ ECS Fargate (FastAPI)
                                                                               │
                  RDS PostgreSQL 16 + pgvector (isolated subnets) ◀────────────┤
                  Bedrock, Secrets Manager, Polly, ECR, Logs  ◀── VPC interface endpoints
```

| Resource | Spec | ~$/month |
|---|---|---|
| ECS Fargate | 1 task, 0.5 vCPU / 1 GB, always on (0 tasks until the first image is pushed) | 18 |
| Internal ALB | no public IP, reached only through the CloudFront VPC origin | 18 |
| VPC interface endpoints | 6, one AZ each: Bedrock, Secrets Manager, ECR api + dkr, Logs, Polly | 44 |
| RDS PostgreSQL 16 | db.t4g.micro, 20 GB gp3, single-AZ, KMS-encrypted, 7-day backups | 14 |
| KMS, Secrets Manager, CloudFront, S3, ECR, Logs, Budgets (the Cognito pool is free and unused) | | ~7 |
| **Infrastructure** | | **~$101** |
| Bedrock + Polly (usage) | capped by `DAILY_MODEL_CALL_CAP` (500/day) and `DAILY_SPEECH_CHAR_CAP` | ~$84 at 200 questions/day |

Details: `docs/architecture/COST_ESTIMATE.md`. No NAT Gateway, no OpenSearch, no SageMaker, no Provisioned Throughput.

## Deploying (operator's own credentials, no CDK bootstrap)

The Hub's service control policy blocks the `cdk-*` bootstrap roles, so this stack uses
`CliCredentialsStackSynthesizer`: CloudFormation runs as **you** (profile `sor-admin`, role `msaih_IsbAdminsPS`).
Use that profile only for infrastructure; the app uses its own task role at runtime.
Never change the two Hub stacks (`StackSet-Isb-...` and `StackSet-StorefrontModelBoundary`).

One-time prerequisite: a private S3 bucket for the template (it is over CloudFormation's 51 KB inline limit):
`sor-cdk-assets-328238828710-us-east-1` (block public access, AES-256, TLS only). It also holds the
research-library import file under `imports/`.

```bash
cd infra
python3 -m venv .venv && source .venv/bin/activate && pip install -r requirements.txt
npx aws-cdk@2 diff   --profile sor-admin                         # review first
npx aws-cdk@2 deploy --profile sor-admin -c api_desired_count=0  # first time: ECR is empty, so 0 tasks
# push the API image (RUNBOOK → first deploy), then:
npx aws-cdk@2 deploy --profile sor-admin -c api_desired_count=1
```

Context options (`-c name=value`): `api_desired_count` (default 0), `daily_model_call_cap` (default 500),
`daily_speech_char_cap` (default 100000, characters sent to Polly per day).

`cdk.context.json` is committed on purpose: it caches the availability-zone list so synthesis needs no lookups.

## After a deploy

`CfnOutput`s (also saved by `--outputs-file`): `WebUrl`, `CloudFrontDistributionId`, `WebBucketName`, `ApiRepoUri`,
`UserPoolId`, `UserPoolClientId`, `ClusterName`, `ApiServiceName`, `MigrateTaskDefinition`, `TaskSubnetId`,
`TaskSecurityGroupId`. The RUNBOOK says which GitHub secrets they become.

## Removal policies

RDS, the KMS keys, the Cognito pool, the ECR repo, the web bucket and the log groups are `RETAIN`:
`cdk destroy` removes the compute and network but keeps the data. Export the library first (`make library-export`).

## Rules this stack follows

- No NAT Gateway: tasks sit in isolated subnets and reach AWS services through VPC endpoints (plus the free S3 gateway endpoint).
  A new AWS API call from the app needs an endpoint here first.
- The `public` subnets hold only the internet gateway that CloudFront VPC origins require. Nothing runs in them.
- Secrets are never in code: RDS credentials are injected by ECS from Secrets Manager; the app builds its database URL from them.
