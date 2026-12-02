"""Reading Helper production stack.

Topology
--------
  CloudFront → S3 (web frontend, static files)
  App Runner  → RDS PostgreSQL 16 + pgvector  (API; VPC connector keeps DB off the internet)
  Bedrock     ← App Runner via VPC endpoint    (no NAT Gateway; approved stack)
  Secrets Mgr ← App Runner via VPC endpoint
  Cognito     ← App Runner + browser           (invite-only; MFA available)

Why App Runner over ECS Fargate
--------------------------------
App Runner requires far less operational work (no cluster, no task definitions, no ALB, no
capacity providers). Built-in blue-green deploys, HTTPS, auto-scaling to zero. For a pilot with
one team and < 500 teachers, the trade-off is easy. If concurrency requirements grow or VPC
routing needs fine-grained control, migrate to ECS Fargate (the container image is the same).

App Runner maintenance mode (2026-03-31)
-----------------------------------------
AWS placed App Runner in maintenance mode on 2026-03-31 (no new features; existing resources
continue running). For the PoC pilot this is acceptable — AWS gives advance notice before any
retirement. If the pilot is extended or expanded, migrate compute to ECS Fargate + ALB before
App Runner is retired; the Docker image is identical. ECS Fargate + ALB would add ~$15–20/mo
to the cost estimate but is fully supported.

NOTE: Before this stack can be deployed, the Hub's Innovation Sandbox service control policy
(SCP p-bzauo53j) must be updated to allow CloudFormation and the required service APIs.
See docs/guides/RUNBOOK.md → "Needs Viktoriia — SCP permission issue".

Cost estimate (us-east-2, 2026 rates, 200 calls/day × 30 days)
-----------------------------------------------------------------
  App Runner (0.5 vCPU / 1 GB, ~2 h/day active)  ~$5/mo
  RDS db.t4g.micro (20 GB gp3, single-AZ)         ~$15/mo
  CloudFront + S3 (small traffic)                 ~$1/mo
  Cognito (< 50 users, free tier)                  $0/mo
  Bedrock (200 Q/day × $0.014/Q × 30 days)        ~$84/mo
  Secrets Manager (2 secrets)                     ~$0.80/mo
  VPC endpoints (2 × 730 h)                       ~$15/mo
  Total                                           ~$120/mo
"""

from __future__ import annotations

import aws_cdk as cdk
import aws_cdk.aws_apprunner as apprunner
import aws_cdk.aws_budgets as budgets
import aws_cdk.aws_cloudfront as cloudfront
import aws_cdk.aws_cloudfront_origins as origins
import aws_cdk.aws_cognito as cognito
import aws_cdk.aws_ec2 as ec2
import aws_cdk.aws_ecr as ecr
import aws_cdk.aws_iam as iam
import aws_cdk.aws_kms as kms
import aws_cdk.aws_logs as logs
import aws_cdk.aws_rds as rds
import aws_cdk.aws_s3 as s3
import aws_cdk.aws_secretsmanager as secretsmanager
from constructs import Construct

_ALERT_EMAIL = "viktoriia.lavrentiv@usm.edu"


class SorStack(cdk.Stack):
    def __init__(self, scope: Construct, construct_id: str, **kwargs: object) -> None:
        super().__init__(scope, construct_id, **kwargs)

        # ------------------------------------------------------------------ KMS keys
        db_key = kms.Key(
            self,
            "DbKey",
            description="SoR RDS encryption key",
            enable_key_rotation=True,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )
        secret_key = kms.Key(
            self,
            "SecretKey",
            description="SoR Secrets Manager encryption key",
            enable_key_rotation=True,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        # ------------------------------------------------------------------ VPC
        vpc = ec2.Vpc(
            self,
            "Vpc",
            max_azs=2,
            subnet_configuration=[
                # Private with egress: for App Runner VPC connector + VPC endpoints
                ec2.SubnetConfiguration(
                    name="private",
                    subnet_type=ec2.SubnetType.PRIVATE_WITH_EGRESS,
                    cidr_mask=24,
                ),
                # Isolated: RDS only, no internet
                ec2.SubnetConfiguration(
                    name="db",
                    subnet_type=ec2.SubnetType.PRIVATE_ISOLATED,
                    cidr_mask=24,
                ),
            ],
            # No NAT Gateway: approved stack forbids them. Outbound internet goes via VPC
            # endpoints only. App Runner's public endpoint handles inbound HTTPS.
            nat_gateways=0,
        )

        # ---- VPC interface endpoints (no NAT Gateway needed for these services)
        bedrock_sg = ec2.SecurityGroup(self, "BedrockEndpointSg", vpc=vpc, description="Bedrock endpoint")
        sm_sg = ec2.SecurityGroup(self, "SmEndpointSg", vpc=vpc, description="Secrets Manager endpoint")

        vpc.add_interface_endpoint(
            "BedrockRuntimeEndpoint",
            service=ec2.InterfaceVpcEndpointAwsService("bedrock-runtime"),
            subnets=ec2.SubnetSelection(subnet_type=ec2.SubnetType.PRIVATE_WITH_EGRESS),
            security_groups=[bedrock_sg],
            private_dns_enabled=True,
        )
        vpc.add_interface_endpoint(
            "SecretsManagerEndpoint",
            service=ec2.InterfaceVpcEndpointAwsService.SECRETS_MANAGER,
            subnets=ec2.SubnetSelection(subnet_type=ec2.SubnetType.PRIVATE_WITH_EGRESS),
            security_groups=[sm_sg],
            private_dns_enabled=True,
        )
        # S3 gateway endpoint (free; App Runner may need it for ECR layer pulls)
        vpc.add_gateway_endpoint(
            "S3Endpoint",
            service=ec2.GatewayVpcEndpointAwsService.S3,
        )

        # ------------------------------------------------------------------ RDS
        db_sg = ec2.SecurityGroup(self, "DbSg", vpc=vpc, description="RDS PostgreSQL")

        db_creds = rds.Credentials.from_generated_secret(
            "sor",
            secret_name="sor/db-credentials",
            encryption_key=secret_key,
        )

        db = rds.DatabaseInstance(
            self,
            "Db",
            engine=rds.DatabaseInstanceEngine.postgres(
                version=rds.PostgresEngineVersion.VER_16
            ),
            instance_type=ec2.InstanceType.of(
                ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO
            ),
            vpc=vpc,
            vpc_subnets=ec2.SubnetSelection(subnet_type=ec2.SubnetType.PRIVATE_ISOLATED),
            security_groups=[db_sg],
            credentials=db_creds,
            database_name="sor",
            storage_type=rds.StorageType.GP3,
            allocated_storage=20,
            storage_encrypted=True,
            storage_encryption_key=db_key,
            multi_az=False,  # single-AZ for PoC cost savings (noted in CLAUDE.md)
            backup_retention=cdk.Duration.days(7),
            deletion_protection=True,
            removal_policy=cdk.RemovalPolicy.RETAIN,
            cloudwatch_logs_exports=["postgresql"],
            cloudwatch_logs_retention=logs.RetentionDays.ONE_MONTH,
        )

        # ------------------------------------------------------------------ App Runner ECR repo
        api_repo = ecr.Repository(
            self,
            "ApiRepo",
            repository_name="sor-api",
            image_scan_on_push=True,
            encryption=ecr.RepositoryEncryption.KMS,
            encryption_key=db_key,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        # ------------------------------------------------------------------ App Runner IAM role
        api_role = iam.Role(
            self,
            "ApiRole",
            assumed_by=iam.ServicePrincipal("tasks.apprunner.amazonaws.com"),
            description="Reading Helper API (App Runner instance role)",
        )
        # Bedrock: only the two approved models
        api_role.add_to_policy(
            iam.PolicyStatement(
                effect=iam.Effect.ALLOW,
                actions=["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
                resources=[
                    # Sonnet 4.5 and Haiku 4.5/5.5 cross-region inference profiles
                    f"arn:aws:bedrock:*::foundation-model/anthropic.claude-sonnet-4-5*",
                    f"arn:aws:bedrock:*::foundation-model/anthropic.claude-haiku*",
                    f"arn:aws:bedrock:{self.region}:{self.account}:inference-profile/us.anthropic.*",
                ],
            )
        )
        # Polly: for the natural voice endpoint
        api_role.add_to_policy(
            iam.PolicyStatement(
                effect=iam.Effect.ALLOW,
                actions=["polly:SynthesizeSpeech"],
                resources=["*"],
            )
        )
        # Secrets Manager: read-only for database URL and app secrets
        api_role.add_to_policy(
            iam.PolicyStatement(
                effect=iam.Effect.ALLOW,
                actions=["secretsmanager:GetSecretValue"],
                resources=[
                    f"arn:aws:secretsmanager:{self.region}:{self.account}:secret:sor/*",
                ],
            )
        )

        # App Runner build role (pulls from ECR)
        build_role = iam.Role(
            self,
            "AppRunnerBuildRole",
            assumed_by=iam.ServicePrincipal("build.apprunner.amazonaws.com"),
            managed_policies=[
                iam.ManagedPolicy.from_aws_managed_policy_name(
                    "service-role/AWSAppRunnerServicePolicyForECRAccess"
                )
            ],
        )

        # ------------------------------------------------------------------ App Runner service
        api_sg = ec2.SecurityGroup(self, "ApiSg", vpc=vpc, description="App Runner outbound")
        # Allow App Runner → RDS
        db_sg.add_ingress_rule(
            api_sg,
            ec2.Port.tcp(5432),
            "App Runner API → RDS",
        )
        # Allow App Runner → Bedrock endpoint
        bedrock_sg.add_ingress_rule(api_sg, ec2.Port.tcp(443), "App Runner → Bedrock endpoint")
        sm_sg.add_ingress_rule(api_sg, ec2.Port.tcp(443), "App Runner → Secrets Manager endpoint")

        vpc_connector = apprunner.CfnVpcConnector(
            self,
            "VpcConnector",
            subnets=[s.subnet_id for s in vpc.select_subnets(
                subnet_type=ec2.SubnetType.PRIVATE_WITH_EGRESS
            ).subnets],
            security_groups=[api_sg.security_group_id],
            vpc_connector_name="sor-api",
        )

        # App secrets stored in Secrets Manager (populated by Viktoriia after deploy)
        app_secret = secretsmanager.Secret(
            self,
            "AppSecret",
            secret_name="sor/app",
            description="Reading Helper runtime secrets (JWT_SECRET, GUARDRAIL_ID, etc.)",
            encryption_key=secret_key,
        )

        api_service = apprunner.CfnService(
            self,
            "ApiService",
            service_name="sor-api",
            source_configuration=apprunner.CfnService.SourceConfigurationProperty(
                image_repository=apprunner.CfnService.ImageRepositoryProperty(
                    image_identifier=f"{api_repo.repository_uri}:latest",
                    image_repository_type="ECR",
                    image_configuration=apprunner.CfnService.ImageConfigurationProperty(
                        port="8000",
                        runtime_environment_variables=[
                            apprunner.CfnService.KeyValuePairProperty(
                                name="DATABASE_URL_SECRET_ARN",
                                value=db.secret.secret_arn if db.secret else "",
                            ),
                            apprunner.CfnService.KeyValuePairProperty(
                                name="APP_SECRET_ARN",
                                value=app_secret.secret_arn,
                            ),
                            apprunner.CfnService.KeyValuePairProperty(
                                name="AWS_REGION",
                                value=self.region,
                            ),
                            apprunner.CfnService.KeyValuePairProperty(
                                name="AUTH_MODE",
                                value="cognito",
                            ),
                            apprunner.CfnService.KeyValuePairProperty(
                                name="QA_ENABLED",
                                value="true",
                            ),
                            apprunner.CfnService.KeyValuePairProperty(
                                name="LLM_MODE",
                                value="bedrock",
                            ),
                            apprunner.CfnService.KeyValuePairProperty(
                                name="DAILY_MODEL_CALL_CAP",
                                value="2000",
                            ),
                        ],
                    ),
                ),
                authentication_configuration=apprunner.CfnService.AuthenticationConfigurationProperty(
                    access_role_arn=build_role.role_arn,
                ),
                auto_deployments_enabled=True,
            ),
            instance_configuration=apprunner.CfnService.InstanceConfigurationProperty(
                cpu="0.5 vCPU",
                memory="1 GB",
                instance_role_arn=api_role.role_arn,
            ),
            network_configuration=apprunner.CfnService.NetworkConfigurationProperty(
                egress_configuration=apprunner.CfnService.EgressConfigurationProperty(
                    egress_type="VPC",
                    vpc_connector_arn=vpc_connector.attr_vpc_connector_arn,
                ),
                ingress_configuration=apprunner.CfnService.IngressConfigurationProperty(
                    is_publicly_accessible=True,
                ),
            ),
            health_check_configuration=apprunner.CfnService.HealthCheckConfigurationProperty(
                protocol="HTTP",
                path="/health",
                interval=20,
                timeout=5,
                healthy_threshold=1,
                unhealthy_threshold=3,
            ),
        )
        api_service.add_resource_dependency(vpc_connector)

        # ------------------------------------------------------------------ Cognito
        user_pool = cognito.UserPool(
            self,
            "UserPool",
            user_pool_name="sor-teachers",
            self_sign_up_enabled=False,  # invite-only: admins create users
            sign_in_aliases=cognito.SignInAliases(email=True),
            standard_attributes=cognito.StandardAttributes(
                email=cognito.StandardAttribute(required=True, mutable=True),
                given_name=cognito.StandardAttribute(required=False, mutable=True),
            ),
            password_policy=cognito.PasswordPolicy(
                min_length=12,
                require_uppercase=True,
                require_digits=True,
                require_symbols=False,
            ),
            mfa=cognito.Mfa.OPTIONAL,
            mfa_second_factor=cognito.MfaSecondFactor(sms=False, otp=True),
            account_recovery=cognito.AccountRecovery.EMAIL_ONLY,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        user_pool_client = user_pool.add_client(
            "WebClient",
            user_pool_client_name="sor-web",
            auth_flows=cognito.AuthFlow(user_srp=True),
            id_token_validity=cdk.Duration.hours(8),
            access_token_validity=cdk.Duration.hours(8),
            refresh_token_validity=cdk.Duration.days(30),
        )

        # ------------------------------------------------------------------ S3 + CloudFront
        web_bucket = s3.Bucket(
            self,
            "WebBucket",
            bucket_name=f"sor-web-{self.account}-{self.region}",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED,
            versioned=False,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        # Security-headers response-headers policy (HSTS, CSP, etc.)
        security_headers_policy = cloudfront.ResponseHeadersPolicy(
            self,
            "SecurityHeaders",
            response_headers_policy_name="sor-security-headers",
            security_headers_behavior=cloudfront.ResponseSecurityHeadersBehavior(
                strict_transport_security=cloudfront.ResponseHeadersStrictTransportSecurity(
                    access_control_max_age=cdk.Duration.days(365),
                    include_subdomains=True,
                    preload=False,
                    override=True,
                ),
                content_type_options=cloudfront.ResponseHeadersContentTypeOptions(override=True),
                frame_options=cloudfront.ResponseHeadersFrameOptions(
                    frame_option=cloudfront.HeadersFrameOption.DENY,
                    override=True,
                ),
                xss_protection=cloudfront.ResponseHeadersXSSProtection(
                    protection=True,
                    mode_block=True,
                    override=True,
                ),
                referrer_policy=cloudfront.ResponseHeadersReferrerPolicy(
                    referrer_policy=cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
                    override=True,
                ),
                content_security_policy=cloudfront.ResponseHeadersContentSecurityPolicy(
                    # Tight CSP: allow only our own App Runner API + Cognito + self for fonts/scripts
                    content_security_policy=(
                        "default-src 'self'; "
                        "script-src 'self' 'unsafe-inline'; "
                        "style-src 'self' 'unsafe-inline'; "
                        "img-src 'self' data:; "
                        "font-src 'self'; "
                        "connect-src 'self' https://*.apprunner.amazonaws.com "
                        "https://cognito-idp.us-east-2.amazonaws.com "
                        "https://cognito-identity.us-east-2.amazonaws.com; "
                        "frame-ancestors 'none';"
                    ),
                    override=True,
                ),
            ),
        )

        distribution = cloudfront.Distribution(
            self,
            "Distribution",
            comment="Reading Helper web frontend",
            default_behavior=cloudfront.BehaviorOptions(
                origin=origins.S3BucketOrigin.with_origin_access_control(web_bucket),
                viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                cache_policy=cloudfront.CachePolicy.CACHING_OPTIMIZED,
                response_headers_policy=security_headers_policy,
                compress=True,
            ),
            additional_behaviors={
                # SPA: everything that isn't a static asset → index.html
                "/assets/*": cloudfront.BehaviorOptions(
                    origin=origins.S3BucketOrigin.with_origin_access_control(web_bucket),
                    viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
                    cache_policy=cloudfront.CachePolicy.CACHING_OPTIMIZED,
                    response_headers_policy=security_headers_policy,
                    compress=True,
                ),
            },
            error_responses=[
                cloudfront.ErrorResponse(
                    http_status=403,
                    response_http_status=200,
                    response_page_path="/index.html",
                    ttl=cdk.Duration.seconds(0),
                ),
                cloudfront.ErrorResponse(
                    http_status=404,
                    response_http_status=200,
                    response_page_path="/index.html",
                    ttl=cdk.Duration.seconds(0),
                ),
            ],
            minimum_protocol_version=cloudfront.SecurityPolicyProtocol.TLS_V1_2_2021,
        )

        # ------------------------------------------------------------------ AWS Budgets alerts
        for amount in [100, 250, 500]:
            budgets.CfnBudget(
                self,
                f"Budget{amount}",
                budget=budgets.CfnBudget.BudgetDataProperty(
                    budget_name=f"sor-{amount}",
                    budget_type="COST",
                    time_unit="MONTHLY",
                    budget_limit=budgets.CfnBudget.SpendProperty(
                        amount=amount,
                        unit="USD",
                    ),
                ),
                notifications_with_subscribers=[
                    budgets.CfnBudget.NotificationWithSubscribersProperty(
                        notification=budgets.CfnBudget.NotificationProperty(
                            notification_type="ACTUAL",
                            comparison_operator="GREATER_THAN",
                            threshold=100,
                            threshold_type="PERCENTAGE",
                        ),
                        subscribers=[
                            budgets.CfnBudget.SubscriberProperty(
                                subscription_type="EMAIL",
                                address=_ALERT_EMAIL,
                            )
                        ],
                    )
                ],
            )

        # ------------------------------------------------------------------ Outputs
        cdk.CfnOutput(self, "ApiRepoUri", value=api_repo.repository_uri, description="ECR repo for the API image")
        cdk.CfnOutput(self, "ApiServiceUrl", value=api_service.attr_service_url, description="App Runner service URL (no https://)")
        cdk.CfnOutput(self, "WebBucketName", value=web_bucket.bucket_name, description="S3 bucket for the web build")
        cdk.CfnOutput(self, "WebUrl", value=f"https://{distribution.distribution_domain_name}", description="CloudFront URL for the web app")
        cdk.CfnOutput(self, "UserPoolId", value=user_pool.user_pool_id, description="Cognito user pool ID")
        cdk.CfnOutput(self, "UserPoolClientId", value=user_pool_client.user_pool_client_id, description="Cognito web client ID")
        cdk.CfnOutput(self, "DbSecretArn", value=db.secret.secret_arn if db.secret else "none", description="Secrets Manager ARN for DB credentials")
        cdk.CfnOutput(self, "AppSecretArn", value=app_secret.secret_arn, description="Secrets Manager ARN for app secrets (JWT_SECRET, GUARDRAIL_ID)")
