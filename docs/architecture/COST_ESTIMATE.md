# Monthly cost estimate (us-east-1, 730 h/month, list prices, December 2026)

Always-on infrastructure created by `infra/` (CDK stack `SorStack`):

| Service | What | $/month |
|---|---|---|
| ECS Fargate | 1 task, 0.5 vCPU / 1 GB, x86, 24x7 | 18.0 |
| Application Load Balancer | 1 internal ALB (reached through a CloudFront VPC origin, no extra charge), minimal traffic | 18.0 |
| VPC interface endpoints | 6 x 1 AZ (Bedrock, Secrets Manager, ECR api, ECR dkr, Logs, Polly) at $0.01/h | 43.8 |
| RDS PostgreSQL | db.t4g.micro single-AZ + 20 GB gp3 + 7-day backups | 14.0 |
| KMS | 2 customer keys | 2.0 |
| Secrets Manager | 2 secrets | 0.8 |
| CloudFront + S3 + ECR + Cognito | small traffic, free tiers | ~2.0 |
| CloudWatch Logs | 30-day retention | ~1.0 |
| AWS Budgets | 3 budgets (first 2 free) | 0.6 |
| NAT Gateway, OpenSearch, SageMaker, Provisioned Throughput | **not created** | 0 |
| **Infrastructure total** | | **~$101** |
| Bedrock (usage) | 200 questions/day x ~$0.014 x 30 | ~$84 |
| **Expected total** | | **~$185** |

Worst case: the daily model cap (500 calls) is about $7/day, roughly $210/month if reached every day; speech is capped at 100,000 characters/day (about $3/day at generative-voice prices).
Right after the first deploy the service runs 0 tasks, so Fargate is $0 until the image is pushed.

Levers: drop the Polly endpoint (-$7.3);
stop the task when not in use (`aws ecs update-service --desired-count 0`, -$18).
