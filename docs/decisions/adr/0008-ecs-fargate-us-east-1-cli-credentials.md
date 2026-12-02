# ADR 0008: ECS Fargate + ALB in us-east-1, deployed with the operator's own credentials

Date: 2026-12-02. Status: accepted (Viktoriia, in chat).

## Context
Three facts from the first deploy attempt changed the plan:

1. **App Runner is closed to new customers** (AWS announcement effective 2026-04-30; docs: "App Runner availability change").
   This account has no App Runner services, so it is a new customer. We did not try to create one: it would likely fail
   and the service gets no new features. AWS recommends ECS Express Mode / Fargate.
2. **The Hub's SCP (`p-bzauo53j`) denies the `cdk-hnb659fds-*` bootstrap roles** (for example `ec2:DescribeAvailabilityZones`
   was denied for the CDK lookup role) while the `msaih_IsbAdminsPS` login (profile `sor-admin`) is allowed.
3. The Hub's two stacks (`StackSet-Isb-...-SandboxAccountResources`, `StackSet-StorefrontModelBoundary`) live in us-east-1.
   We must not change them and must not depend on changes to them.

## Decision
- **API host: ECS Fargate + Application Load Balancer** (same container image). Not App Runner.
- **Region: us-east-1**, account `328238828710`, pinned in `infra/app.py`.
- **Deploy identity: `CliCredentialsStackSynthesizer`.** CloudFormation runs as whoever runs `cdk deploy` (profile `sor-admin`).
  Availability zones are hard-coded so synthesis needs no EC2 lookup. No `cdk bootstrap`; the only prerequisite is one plain
  private S3 bucket (`sor-cdk-assets-<account>-us-east-1`) because the template is over CloudFormation's 51 KB inline limit.
  No CDK roles, no AdministratorAccess role left behind. The CDKToolkit stack made in us-east-2 was deleted.
- **One origin for the browser, no public load balancer:** CloudFront serves the web build from S3 and forwards `/api/*` and
  `/health` through a **CloudFront VPC origin** to an **internal** ALB in private subnets (no public IP, no internet route).
  The CloudFront-to-ALB hop is HTTP but stays on AWS-managed network interfaces inside our VPC, so nothing travels over the
  internet in plain text. The ALB security group admits only CloudFront's origin-facing prefix list. The `public` subnets hold
  only the internet gateway that VPC origins require. There is no custom domain or certificate, so the viewer connection uses
  CloudFront's default `*.cloudfront.net` certificate.
- **No NAT Gateway.** Tasks run in isolated subnets and reach Bedrock, Secrets Manager, Polly, ECR and CloudWatch Logs through
  VPC interface endpoints (all in the task's AZ, so no cross-AZ traffic) plus the free S3 gateway endpoint.
- **Admins** are Cognito users in group `admin` plus a `users` row; one-off DB work runs as Fargate tasks (`scripts/ecs-task.sh`) because RDS has no public address.
- **First deploy runs with 0 tasks** (the ECR repo is empty). CI pushes the image; then deploy with `-c api_desired_count=1`.

## Consequences
- Adds an ALB and six interface endpoints (kept by decision, "endpoints, not internet"): infra cost ~$101/mo (see `docs/architecture/COST_ESTIMATE.md`).
  Cheaper alternative: tasks with a public IP and no endpoints (about -$40/mo) at the price of leaving the "endpoints, not internet" rule.
- CloudFront's default certificate fixes the minimum TLS version at TLSv1; a custom domain + ACM certificate would let us set TLS 1.2.
- The VPC origin hop is plain HTTP inside AWS's network; a domain + ACM certificate on the ALB would encrypt it too.
- Daily caps for the deployed stack: `DAILY_MODEL_CALL_CAP=500`, `DAILY_SPEECH_CHAR_CAP=100000` (characters sent to Polly, about 500 answers at ~200 characters). Both are CDK context values.
- The Hub may allow the CDK roles later; switching back is a one-line synthesizer change.
