"""Reading Helper production stack (us-east-1, ECS Fargate + ALB).

Topology
--------
  Browser → CloudFront (HTTPS, *.cloudfront.net)
              ├─ default             → S3 (web frontend, via origin access control)
              └─ /api/*, /health     → CloudFront VPC origin → INTERNAL ALB → ECS Fargate task (FastAPI)
  Fargate task → RDS PostgreSQL 16 + pgvector      (isolated subnets, no internet route)
  Fargate task → Bedrock / Secrets Manager / Polly / ECR / Logs  via VPC interface endpoints
                 (no NAT Gateway; approved stack)
  Sign-in      the API's own (ADR 0009); token key in Secrets Manager. A Cognito pool exists but is unused.

Why ECS Fargate + ALB (ADR 0008)
--------------------------------
AWS closed App Runner to new customers on 2026-04-30 (this account has no App Runner services,
so it counts as new). Fargate + ALB is fully supported. Same container image.

Origin protection: the ALB is internal (private subnets, no public IP, no internet route). CloudFront
reaches it through a VPC origin (AWS-managed ENIs inside our VPC), so the HTTP hop between CloudFront and
the ALB never touches the internet. Only CloudFront's origin-facing prefix list may connect to the ALB.

Deploy identity: this stack is deployed with the operator's own credentials
(CliCredentialsStackSynthesizer, see app.py). No cdk-* bootstrap roles exist in the account,
because the Hub's SCP blocks them (RUNBOOK).

Cost: see docs/architecture/COST_ESTIMATE.md (us-east-1, 2026 rates).
"""

from __future__ import annotations

import aws_cdk as cdk
import aws_cdk.aws_budgets as budgets
import aws_cdk.aws_cloudfront as cloudfront
import aws_cdk.aws_cloudfront_origins as origins
import aws_cdk.aws_cognito as cognito
import aws_cdk.aws_ec2 as ec2
import aws_cdk.aws_ecr as ecr
import aws_cdk.aws_ecs as ecs
import aws_cdk.aws_elasticloadbalancingv2 as elbv2
import aws_cdk.aws_iam as iam
import aws_cdk.aws_kms as kms
import aws_cdk.aws_logs as logs
import aws_cdk.aws_rds as rds
import aws_cdk.aws_s3 as s3
import aws_cdk.aws_secretsmanager as secretsmanager
from constructs import Construct

_ALERT_EMAIL = "viktoriia.lavrentiv@usm.edu"
_SIGNING_KEY_SECRET = "sor/auth-signing-key"  # created by scripts/signing-key.sh, not by CDK
# This repository issues "immutable" OIDC subjects (owner and repo ids, so a rename or a re-created repo
# cannot reuse the trust). `gh api repos/<owner>/<repo>/actions/oidc/customization/sub` shows the prefix.
_GITHUB_SUB_PREFIX = "repo:christianmcknight75@183379287/Science-of-Reading-AWS-Bedrock@1433847609"
# Hard-coded so synthesis needs no EC2 lookup (the Hub SCP blocks the CDK lookup role).
_AZS = ["us-east-1a", "us-east-1b"]
_TASK_AZ = _AZS[0]  # one task, one AZ: interface endpoints live here too (no cross-AZ traffic)
_CLOUDFRONT_PREFIX_LIST = "pl-3b927c52"  # com.amazonaws.global.cloudfront.origin-facing, us-east-1


class SorStack(cdk.Stack):
    def __init__(self, scope: Construct, construct_id: str, **kwargs: object) -> None:
        super().__init__(scope, construct_id, **kwargs)

        model_cap = str(self.node.try_get_context("daily_model_call_cap") or 500)
        speech_cap = str(self.node.try_get_context("daily_speech_char_cap") or 100000)
        # 0 on the very first deploy (ECR is empty, so no image to run yet); 1 afterwards.
        desired_count = int(self.node.try_get_context("api_desired_count") or 0)

        # ------------------------------------------------------------------ KMS keys
        db_key = kms.Key(
            self, "DbKey", description="SoR RDS / ECR encryption key",
            enable_key_rotation=True, removal_policy=cdk.RemovalPolicy.RETAIN,
        )
        secret_key = kms.Key(
            self, "SecretKey", description="SoR Secrets Manager encryption key",
            enable_key_rotation=True, removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        # ------------------------------------------------------------------ VPC
        vpc = ec2.Vpc(
            self,
            "Vpc",
            availability_zones=_AZS,
            nat_gateways=0,  # approved stack forbids NAT Gateways
            subnet_configuration=[
                # Holds only the internet gateway that CloudFront VPC origins require. Nothing runs here:
                # no ALB, no tasks, no public IPs.
                ec2.SubnetConfiguration(name="public", subnet_type=ec2.SubnetType.PUBLIC, cidr_mask=24),
                # Fargate tasks: no route to the internet; AWS services via endpoints only
                ec2.SubnetConfiguration(name="app", subnet_type=ec2.SubnetType.PRIVATE_ISOLATED, cidr_mask=24),
                ec2.SubnetConfiguration(name="db", subnet_type=ec2.SubnetType.PRIVATE_ISOLATED, cidr_mask=24),
            ],
        )
        app_subnets = ec2.SubnetSelection(subnet_group_name="app", availability_zones=[_TASK_AZ])

        task_sg = ec2.SecurityGroup(self, "TaskSg", vpc=vpc, description="Fargate API tasks")
        endpoint_sg = ec2.SecurityGroup(self, "EndpointSg", vpc=vpc, description="VPC interface endpoints")
        endpoint_sg.add_ingress_rule(task_sg, ec2.Port.tcp(443), "API tasks to AWS service endpoints")

        for name, service in {
            "BedrockRuntime": ec2.InterfaceVpcEndpointAwsService("bedrock-runtime"),
            "SecretsManager": ec2.InterfaceVpcEndpointAwsService.SECRETS_MANAGER,
            "EcrApi": ec2.InterfaceVpcEndpointAwsService.ECR,
            "EcrDocker": ec2.InterfaceVpcEndpointAwsService.ECR_DOCKER,
            "Logs": ec2.InterfaceVpcEndpointAwsService.CLOUDWATCH_LOGS,
            "Polly": ec2.InterfaceVpcEndpointAwsService("polly"),
        }.items():
            vpc.add_interface_endpoint(
                f"{name}Endpoint", service=service, subnets=app_subnets,
                security_groups=[endpoint_sg], private_dns_enabled=True,
            )
        # S3 gateway endpoint is free; Fargate needs it to pull ECR image layers.
        vpc.add_gateway_endpoint("S3Endpoint", service=ec2.GatewayVpcEndpointAwsService.S3)

        # ------------------------------------------------------------------ RDS
        db_sg = ec2.SecurityGroup(self, "DbSg", vpc=vpc, description="RDS PostgreSQL")
        db_sg.add_ingress_rule(task_sg, ec2.Port.tcp(5432), "API tasks to RDS")

        db = rds.DatabaseInstance(
            self,
            "Db",
            engine=rds.DatabaseInstanceEngine.postgres(version=rds.PostgresEngineVersion.VER_16),
            instance_type=ec2.InstanceType.of(ec2.InstanceClass.T4G, ec2.InstanceSize.MICRO),
            vpc=vpc,
            vpc_subnets=ec2.SubnetSelection(subnet_group_name="db"),
            security_groups=[db_sg],
            credentials=rds.Credentials.from_generated_secret(
                "sor", secret_name="sor/db-credentials", encryption_key=secret_key
            ),
            database_name="sor",
            storage_type=rds.StorageType.GP3,
            allocated_storage=20,
            storage_encrypted=True,
            storage_encryption_key=db_key,
            multi_az=False,  # single-AZ for PoC cost savings (see docs/PROJECT_RULES.md)
            backup_retention=cdk.Duration.days(7),
            deletion_protection=True,
            removal_policy=cdk.RemovalPolicy.RETAIN,
            instance_identifier="sor",
            cloudwatch_logs_exports=["postgresql"],
        )
        # Pre-created so retention is 30 days without CDK's log-retention Lambda (extra role + asset).
        logs.LogGroup(
            self, "DbLogs", log_group_name="/aws/rds/instance/sor/postgresql",
            retention=logs.RetentionDays.ONE_MONTH, removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        app_secret = secretsmanager.Secret(
            self, "AppSecret", secret_name="sor/app",
            description="Reading Helper runtime secrets (JWT_SECRET, GUARDRAIL_ID, etc.)",
            encryption_key=secret_key,
        )

        # ------------------------------------------------------------------ ECR
        api_repo = ecr.Repository(
            self, "ApiRepo", repository_name="sor-api", image_scan_on_push=True,
            encryption=ecr.RepositoryEncryption.KMS, encryption_key=db_key,
            removal_policy=cdk.RemovalPolicy.RETAIN,
            lifecycle_rules=[ecr.LifecycleRule(max_image_count=10, description="keep last 10")],
        )

        # ------------------------------------------------------------------ Cognito
        user_pool = cognito.UserPool(
            self, "UserPool", user_pool_name="sor-teachers",
            self_sign_up_enabled=False,  # invite-only: admins create users
            sign_in_aliases=cognito.SignInAliases(email=True),
            standard_attributes=cognito.StandardAttributes(
                email=cognito.StandardAttribute(required=True, mutable=True),
                given_name=cognito.StandardAttribute(required=False, mutable=True),
            ),
            password_policy=cognito.PasswordPolicy(
                min_length=12, require_uppercase=True, require_digits=True, require_symbols=False,
            ),
            mfa=cognito.Mfa.OPTIONAL,
            mfa_second_factor=cognito.MfaSecondFactor(sms=False, otp=True),
            account_recovery=cognito.AccountRecovery.EMAIL_ONLY,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )
        cognito.CfnUserPoolGroup(
            self, "AdminGroup", user_pool_id=user_pool.user_pool_id, group_name="admin",
            description="Reading Helper administrators (source review, accounts)",
        )
        user_pool_client = user_pool.add_client(
            "WebClient", user_pool_client_name="sor-web",
            auth_flows=cognito.AuthFlow(user_srp=True),
            id_token_validity=cdk.Duration.hours(8),
            access_token_validity=cdk.Duration.hours(8),
            refresh_token_validity=cdk.Duration.days(30),
        )

        # ------------------------------------------------------------------ ECS task
        task_role = iam.Role(
            self, "ApiTaskRole",
            assumed_by=iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
            description="Reading Helper API (runtime permissions)",
        )
        task_role.add_to_policy(iam.PolicyStatement(
            actions=["bedrock:InvokeModel", "bedrock:InvokeModelWithResponseStream"],
            resources=[
                "arn:aws:bedrock:*::foundation-model/anthropic.claude-sonnet-4-5*",
                "arn:aws:bedrock:*::foundation-model/anthropic.claude-haiku*",
                f"arn:aws:bedrock:{self.region}:{self.account}:inference-profile/us.anthropic.*",
            ],
        ))
        task_role.add_to_policy(iam.PolicyStatement(
            actions=["polly:SynthesizeSpeech"], resources=["*"],
        ))
        db_secret = db.secret
        assert db_secret is not None
        app_secret.grant_read(task_role)
        # Library import / user creation one-off tasks read the private import file from this bucket.
        task_role.add_to_policy(iam.PolicyStatement(
            actions=["s3:GetObject"],
            resources=[f"arn:aws:s3:::sor-cdk-assets-{self.account}-{self.region}/imports/*"],
        ))
        # The key that signs sign-in tokens. Created out of band by scripts/signing-key.sh (a fresh RSA
        # key is generated straight into Secrets Manager, never written to disk, git or the image).
        # The API reads it at start and refuses to start without it (AUTH_REQUIRE_MANAGED_KEY).
        signing_key_secret = secretsmanager.Secret.from_secret_name_v2(
            self, "AuthSigningKey", _SIGNING_KEY_SECRET
        )
        signing_key_secret.grant_read(task_role)
        secret_key.grant_decrypt(task_role)

        cluster = ecs.Cluster(self, "Cluster", cluster_name="sor", vpc=vpc)
        log_group = logs.LogGroup(
            self, "ApiLogs", log_group_name="/sor/api",
            retention=logs.RetentionDays.ONE_MONTH, removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        def task_definition(construct_id: str, family: str) -> ecs.FargateTaskDefinition:
            td = ecs.FargateTaskDefinition(
                self, construct_id, family=family, cpu=512, memory_limit_mib=1024,
                task_role=task_role,
                runtime_platform=ecs.RuntimePlatform(
                    cpu_architecture=ecs.CpuArchitecture.X86_64,
                    operating_system_family=ecs.OperatingSystemFamily.LINUX,
                ),
            )
            return td

        env = {
            "AWS_REGION": self.region,
            # The app's own sign-in (invite-only accounts, scrypt passwords, lockout). The Cognito pool
            # below is created but unused; sign-in does not depend on it.
            "AUTH_MODE": "local",
            "AUTH_ISSUER": "reading-helper",
            "AUTH_SIGNING_KEY_SECRET_ID": _SIGNING_KEY_SECRET,
            "AUTH_REQUIRE_MANAGED_KEY": "true",  # no dev or generated key, ever, on AWS
            # CloudFront's VPC origin and the ALB each append one address to X-Forwarded-For.
            "TRUSTED_PROXY_HOPS": "1",
            "QA_ENABLED": "true",
            "LLM_MODE": "bedrock",
            "DAILY_MODEL_CALL_CAP": model_cap,
            "DAILY_SPEECH_CHAR_CAP": speech_cap,
        }
        # Injected by ECS at task start from Secrets Manager (the app builds DATABASE_URL from these).
        secrets = {
            "DB_HOST": ecs.Secret.from_secrets_manager(db_secret, "host"),
            "DB_PORT": ecs.Secret.from_secrets_manager(db_secret, "port"),
            "DB_NAME": ecs.Secret.from_secrets_manager(db_secret, "dbname"),
            "DB_USER": ecs.Secret.from_secrets_manager(db_secret, "username"),
            "DB_PASSWORD": ecs.Secret.from_secrets_manager(db_secret, "password"),
        }

        api_td = task_definition("ApiTaskDef", "sor-api")
        api_td.add_container(
            "api",
            image=ecs.ContainerImage.from_ecr_repository(api_repo, "latest"),
            environment=env,
            secrets=secrets,
            port_mappings=[ecs.PortMapping(container_port=8000)],
            logging=ecs.LogDrivers.aws_logs(stream_prefix="api", log_group=log_group),
        )
        # One-off task for database migrations (same image, different command). Free until run.
        migrate_td = task_definition("MigrateTaskDef", "sor-migrate")
        migrate_td.add_container(
            "api",
            image=ecs.ContainerImage.from_ecr_repository(api_repo, "latest"),
            environment=env,
            secrets=secrets,
            command=["alembic", "upgrade", "head"],
            logging=ecs.LogDrivers.aws_logs(stream_prefix="migrate", log_group=log_group),
        )

        # ------------------------------------------------------------------ Internal ALB
        alb_sg = ec2.SecurityGroup(self, "AlbSg", vpc=vpc, description="Internal ALB (CloudFront VPC origin)")
        alb_sg.add_ingress_rule(
            ec2.Peer.prefix_list(_CLOUDFRONT_PREFIX_LIST), ec2.Port.tcp(80),
            "CloudFront origin-facing addresses only (arrive through the VPC origin)",
        )
        task_sg.add_ingress_rule(alb_sg, ec2.Port.tcp(8000), "ALB to API tasks")

        alb = elbv2.ApplicationLoadBalancer(
            self, "Alb", vpc=vpc, internet_facing=False, security_group=alb_sg,
            vpc_subnets=ec2.SubnetSelection(subnet_group_name="app"),
            idle_timeout=cdk.Duration.seconds(60),
            drop_invalid_header_fields=True,
        )

        service = ecs.FargateService(
            self, "ApiService", cluster=cluster, task_definition=api_td,
            service_name="sor-api", desired_count=desired_count,
            security_groups=[task_sg], vpc_subnets=app_subnets, assign_public_ip=False,
            circuit_breaker=ecs.DeploymentCircuitBreaker(rollback=True),
            min_healthy_percent=100, max_healthy_percent=200,
        )
        target_group = elbv2.ApplicationTargetGroup(
            self, "ApiTargets", vpc=vpc, port=8000, protocol=elbv2.ApplicationProtocol.HTTP,
            target_type=elbv2.TargetType.IP, targets=[service],
            deregistration_delay=cdk.Duration.seconds(30),
            health_check=elbv2.HealthCheck(
                path="/health", healthy_http_codes="200",
                interval=cdk.Duration.seconds(30), timeout=cdk.Duration.seconds(10),
                healthy_threshold_count=2, unhealthy_threshold_count=3,
            ),
        )
        alb.add_listener(
            "Http", port=80, protocol=elbv2.ApplicationProtocol.HTTP, open=False,
            default_action=elbv2.ListenerAction.forward([target_group]),
        )

        # ------------------------------------------------------------------ S3 + CloudFront
        web_bucket = s3.Bucket(
            self, "WebBucket", bucket_name=f"sor-web-{self.account}-{self.region}",
            block_public_access=s3.BlockPublicAccess.BLOCK_ALL,
            encryption=s3.BucketEncryption.S3_MANAGED, enforce_ssl=True,
            removal_policy=cdk.RemovalPolicy.RETAIN,
        )

        security_headers_policy = cloudfront.ResponseHeadersPolicy(
            self, "SecurityHeaders", response_headers_policy_name="sor-security-headers",
            security_headers_behavior=cloudfront.ResponseSecurityHeadersBehavior(
                strict_transport_security=cloudfront.ResponseHeadersStrictTransportSecurity(
                    access_control_max_age=cdk.Duration.days(365), include_subdomains=True,
                    preload=False, override=True,
                ),
                content_type_options=cloudfront.ResponseHeadersContentTypeOptions(override=True),
                frame_options=cloudfront.ResponseHeadersFrameOptions(
                    frame_option=cloudfront.HeadersFrameOption.DENY, override=True,
                ),
                referrer_policy=cloudfront.ResponseHeadersReferrerPolicy(
                    referrer_policy=cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
                    override=True,
                ),
                content_security_policy=cloudfront.ResponseHeadersContentSecurityPolicy(
                    # API is same-origin (/api/* behind CloudFront): no other hosts are needed.
                    content_security_policy=(
                        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                        "img-src 'self' data:; font-src 'self' data:; media-src 'self' blob:; "
                        "connect-src 'self'; "
                        "frame-ancestors 'none'; base-uri 'self'; form-action 'self'"
                    ),
                    override=True,
                ),
            ),
        )

        # Single-page app routing for the S3 behaviors only (a distribution-wide 403/404 error
        # page would also rewrite real API errors into index.html).
        spa_rewrite = cloudfront.Function(
            self, "SpaRewrite",
            code=cloudfront.FunctionCode.from_inline(
                "function handler(event){var r=event.request;"
                "if(r.uri.indexOf('.')===-1){r.uri='/index.html';}return r;}"
            ),
            runtime=cloudfront.FunctionRuntime.JS_2_0,
        )
        s3_origin = origins.S3BucketOrigin.with_origin_access_control(web_bucket)
        s3_behavior = cloudfront.BehaviorOptions(
            origin=s3_origin,
            viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
            cache_policy=cloudfront.CachePolicy.CACHING_OPTIMIZED,
            response_headers_policy=security_headers_policy,
            compress=True,
            function_associations=[cloudfront.FunctionAssociation(
                function=spa_rewrite, event_type=cloudfront.FunctionEventType.VIEWER_REQUEST,
            )],
        )
        api_origin = origins.VpcOrigin.with_application_load_balancer(
            alb,
            protocol_policy=cloudfront.OriginProtocolPolicy.HTTP_ONLY,
            read_timeout=cdk.Duration.seconds(60),
        )
        api_behavior = cloudfront.BehaviorOptions(
            origin=api_origin,
            viewer_protocol_policy=cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
            allowed_methods=cloudfront.AllowedMethods.ALLOW_ALL,
            cache_policy=cloudfront.CachePolicy.CACHING_DISABLED,
            origin_request_policy=cloudfront.OriginRequestPolicy.ALL_VIEWER,
            response_headers_policy=security_headers_policy,
            compress=False,  # keeps streamed answers (SSE) flowing
        )
        distribution = cloudfront.Distribution(
            self, "Distribution", comment="Reading Helper (web + API)",
            default_root_object="index.html",
            default_behavior=s3_behavior,
            additional_behaviors={"/api/*": api_behavior, "/health": api_behavior},
        )

        # ------------------------------------------------------------------ AWS Budgets alerts
        for amount in [100, 250, 500]:
            budgets.CfnBudget(
                self, f"Budget{amount}",
                budget=budgets.CfnBudget.BudgetDataProperty(
                    budget_name=f"sor-{amount}", budget_type="COST", time_unit="MONTHLY",
                    budget_limit=budgets.CfnBudget.SpendProperty(amount=amount, unit="USD"),
                ),
                notifications_with_subscribers=[
                    budgets.CfnBudget.NotificationWithSubscribersProperty(
                        notification=budgets.CfnBudget.NotificationProperty(
                            notification_type="ACTUAL", comparison_operator="GREATER_THAN",
                            threshold=100, threshold_type="PERCENTAGE",
                        ),
                        subscribers=[budgets.CfnBudget.SubscriberProperty(
                            subscription_type="EMAIL", address=_ALERT_EMAIL,
                        )],
                    )
                ],
            )

        # ------------------------------------------------------------------ GitHub Actions deploy role (OIDC)
        # No long-lived AWS keys: the Deploy workflow trades its GitHub token for this role. Only the
        # `main` branch and the `production` environment of this repository may assume it.
        github_oidc = iam.CfnOIDCProvider(
            self, "GitHubOidc", url="https://token.actions.githubusercontent.com",
            client_id_list=["sts.amazonaws.com"],
        )
        deploy_role = iam.Role(
            self, "GithubDeployRole", role_name="sor-github-deploy",
            max_session_duration=cdk.Duration.hours(1),
            assumed_by=iam.FederatedPrincipal(
                github_oidc.attr_arn,
                conditions={
                    "StringEquals": {"token.actions.githubusercontent.com:aud": "sts.amazonaws.com"},
                    "StringLike": {"token.actions.githubusercontent.com:sub": [
                        f"{_GITHUB_SUB_PREFIX}:ref:refs/heads/main",
                        f"{_GITHUB_SUB_PREFIX}:environment:production",
                    ]},
                },
                assume_role_action="sts:AssumeRoleWithWebIdentity",
            ),
        )
        api_repo.grant_pull_push(deploy_role)  # push needs BatchGetImage for the manifest check; includes GetAuthorizationToken
        web_bucket.grant_read_write(deploy_role)
        deploy_role.add_to_policy(iam.PolicyStatement(
            actions=["cloudfront:CreateInvalidation"],
            resources=[f"arn:aws:cloudfront::{self.account}:distribution/{distribution.distribution_id}"],
        ))
        deploy_role.add_to_policy(iam.PolicyStatement(
            actions=["ecs:RunTask"],
            resources=[
                f"arn:aws:ecs:{self.region}:{self.account}:task-definition/sor-migrate:*",
                f"arn:aws:ecs:{self.region}:{self.account}:task-definition/sor-api:*",
            ],
            conditions={"ArnEquals": {"ecs:cluster": cluster.cluster_arn}},
        ))
        deploy_role.add_to_policy(iam.PolicyStatement(
            actions=["ecs:UpdateService", "ecs:DescribeServices"], resources=[service.service_arn],
        ))
        deploy_role.add_to_policy(iam.PolicyStatement(
            actions=["ecs:DescribeTasks"], resources=[f"arn:aws:ecs:{self.region}:{self.account}:task/sor/*"],
        ))
        deploy_role.add_to_policy(iam.PolicyStatement(
            actions=["iam:PassRole"],
            resources=[task_role.role_arn, api_td.obtain_execution_role().role_arn,
                       migrate_td.obtain_execution_role().role_arn],
            conditions={"StringEquals": {"iam:PassedToService": "ecs-tasks.amazonaws.com"}},
        ))

        # ------------------------------------------------------------------ Outputs
        def out(name: str, value: str, desc: str) -> None:
            cdk.CfnOutput(self, name, value=value, description=desc)

        out("ApiRepoUri", api_repo.repository_uri, "ECR repo for the API image")
        out("WebUrl", f"https://{distribution.distribution_domain_name}", "Live site (web + API, one origin)")
        out("CloudFrontDistributionId", distribution.distribution_id, "For cache invalidation")
        out("WebBucketName", web_bucket.bucket_name, "S3 bucket for the web build")
        out("UserPoolId", user_pool.user_pool_id, "Cognito user pool ID")
        out("UserPoolClientId", user_pool_client.user_pool_client_id, "Cognito web client ID")
        out("DbSecretArn", db_secret.secret_arn, "Secrets Manager ARN for DB credentials")
        out("AppSecretArn", app_secret.secret_arn, "Secrets Manager ARN for app secrets")
        out("GithubDeployRoleArn", deploy_role.role_arn, "Role for the GitHub Actions Deploy workflow (secret AWS_DEPLOY_ROLE_ARN)")
        out("ClusterName", cluster.cluster_name, "ECS cluster")
        out("ApiServiceName", service.service_name, "ECS service")
        out("MigrateTaskDefinition", migrate_td.family, "One-off migration task definition")
        out("TaskSubnetId", vpc.select_subnets(subnet_group_name="app", availability_zones=[_TASK_AZ]).subnet_ids[0],
            "Subnet for one-off tasks")
        out("TaskSecurityGroupId", task_sg.security_group_id, "Security group for one-off tasks")
