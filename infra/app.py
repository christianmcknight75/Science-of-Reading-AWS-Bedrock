#!/usr/bin/env python3
"""Reading Helper CDK app.  cdk synth → CloudFormation; cdk deploy → AWS.

Deployed with the operator's own CLI credentials (profile sor-admin), not CDK bootstrap roles:
the Hub's service control policy denies the `cdk-*` roles. See docs/decisions/adr/0008-*.md.
"""
import aws_cdk as cdk
from sor.stack import SorStack

ACCOUNT = "328238828710"  # USM-SOR-ADA-32
REGION = "us-east-1"

app = cdk.App()
SorStack(
    app,
    "SorStack",
    env=cdk.Environment(account=ACCOUNT, region=REGION),
    # Runs CloudFormation as whoever runs `cdk deploy`; creates no IAM roles of its own.
    synthesizer=cdk.CliCredentialsStackSynthesizer(
        file_assets_bucket_name=f"sor-cdk-assets-{ACCOUNT}-{REGION}",
    ),
    description="Reading Helper: ECS Fargate API behind ALB, S3+CloudFront web, RDS pg16, "
    "Cognito. USM AI Innovation Hub, Mississippi ITS",
)
app.synth()
