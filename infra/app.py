#!/usr/bin/env python3
"""Reading Helper CDK app.  cdk synth → CloudFormation; cdk deploy → AWS."""
import aws_cdk as cdk
from sor.stack import SorStack

app = cdk.App()
SorStack(
    app,
    "SorStack",
    env=cdk.Environment(
        account=app.node.try_get_context("account") or None,
        region="us-east-2",
    ),
    description="Reading Helper: API (App Runner), frontend (S3+CloudFront), "
    "database (RDS pg16), auth (Cognito) — USM AI Innovation Hub, Mississippi ITS",
)
app.synth()
