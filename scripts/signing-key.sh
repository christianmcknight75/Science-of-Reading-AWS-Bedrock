#!/usr/bin/env bash
# Create (or rotate) the RSA key that signs Reading Helper sign-in tokens.
#   scripts/signing-key.sh create    first time: generates a key straight into AWS Secrets Manager
#   scripts/signing-key.sh rotate    new key; everyone is signed out (tokens made with the old key stop working)
#
# The key goes from `openssl` into Secrets Manager through a pipe: it is never written to disk,
# never printed, never in git or the container image. The secret is encrypted with the stack's
# Secrets Manager KMS key. After `rotate`, restart the API:
#   aws ecs update-service --cluster sor --service sor-api --force-new-deployment
# Uses AWS_PROFILE (default sor-admin), us-east-1.
set -euo pipefail
PROFILE="${AWS_PROFILE:-sor-admin}"
REGION=us-east-1
NAME=sor/auth-signing-key
aws_() { aws --profile "$PROFILE" --region "$REGION" --no-cli-pager "$@"; }

# the KMS key CDK made for secrets (logical id SecretKey...)
KMS_ID="$(aws_ cloudformation describe-stack-resources --stack-name SorStack \
  --query "StackResources[?starts_with(LogicalResourceId,'SecretKey') && ResourceType=='AWS::KMS::Key'].PhysicalResourceId | [0]" \
  --output text)"
[ -n "$KMS_ID" ] && [ "$KMS_ID" != "None" ] || { echo "could not find the stack's KMS key" >&2; exit 1; }

case "${1:-}" in
  create)
    openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 2>/dev/null |
      aws_ secretsmanager create-secret --name "$NAME" --kms-key-id "$KMS_ID" \
        --description "Reading Helper sign-in token signing key (RSA, PEM)" \
        --secret-string file:///dev/stdin --query Name --output text
    ;;
  rotate)
    openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 2>/dev/null |
      aws_ secretsmanager put-secret-value --secret-id "$NAME" \
        --secret-string file:///dev/stdin --query VersionId --output text
    ;;
  *) echo "usage: $0 create|rotate" >&2; exit 2 ;;
esac
