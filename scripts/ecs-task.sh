#!/usr/bin/env bash
# Run a one-off command in the live environment as a Fargate task (the database has no public address).
#   scripts/ecs-task.sh migrate
#   scripts/ecs-task.sh seed
#   scripts/ecs-task.sh library-import          (needs s3://<assets bucket>/imports/library.sql, see RUNBOOK)
#   scripts/ecs-task.sh create-admin --email E --name N --district D --cognito-sub SUB
#   scripts/ecs-task.sh create-user --email E --name N --district D [--role teacher|admin]
#   scripts/ecs-task.sh run <any command...>    e.g. run python -c "print(1)"
# Uses AWS_PROFILE (default sor-admin), stack SorStack in us-east-1. Prints the exit code and the task's log.
set -euo pipefail
PROFILE="${AWS_PROFILE:-sor-admin}"
REGION=us-east-1
BUCKET="sor-cdk-assets-328238828710-us-east-1"
aws_() { aws --profile "$PROFILE" --region "$REGION" --no-cli-pager "$@"; }
out() { aws_ cloudformation describe-stacks --stack-name SorStack \
  --query "Stacks[0].Outputs[?OutputKey=='$1'].OutputValue" --output text; }

cmd="${1:-}"; [ -n "$cmd" ] || { sed -n 2,8p "$0"; exit 2; }; shift
case "$cmd" in
  migrate)        TD="$(out MigrateTaskDefinition)"; COMMAND=() ;;
  seed)           TD=sor-api; COMMAND=(sh -c "python -m app.seed myths && python -m app.seed standards seed/standards/ms_ccr_ela_k3.csv") ;;
  library-import) TD=sor-api; COMMAND=(python -m app.ops library-import "s3://$BUCKET/imports/library.sql") ;;
  create-admin)   TD=sor-api; COMMAND=(python -m app.ops create-admin "$@") ;;
  create-user)    TD=sor-api; COMMAND=(python -m app.ops create-user "$@") ;;
  run)            TD=sor-api; COMMAND=("$@") ;;
  *) echo "unknown command: $cmd" >&2; exit 2 ;;
esac

CLUSTER="$(out ClusterName)"; SUBNET="$(out TaskSubnetId)"; SG="$(out TaskSecurityGroupId)"
ARGS=(ecs run-task --cluster "$CLUSTER" --task-definition "$TD" --launch-type FARGATE
  --network-configuration "awsvpcConfiguration={subnets=[$SUBNET],securityGroups=[$SG],assignPublicIp=DISABLED}"
  --query 'tasks[0].taskArn' --output text)
if [ ${#COMMAND[@]} -gt 0 ]; then
  JSON="$(python3 -c 'import json,sys; print(json.dumps({"containerOverrides":[{"name":"api","command":sys.argv[1:]}]}))' "${COMMAND[@]}")"
  ARGS+=(--overrides "$JSON")
fi
TASK="$(aws_ "${ARGS[@]}")"
echo "started $TASK"
aws_ ecs wait tasks-stopped --cluster "$CLUSTER" --tasks "$TASK"
read -r CODE REASON < <(aws_ ecs describe-tasks --cluster "$CLUSTER" --tasks "$TASK" \
  --query 'tasks[0].containers[0].[exitCode,reason]' --output text)
ID="${TASK##*/}"
aws_ logs get-log-events --log-group-name /sor/api --log-stream-name "$([ "$cmd" = migrate ] && echo migrate || echo api)/api/$ID" \
  --query 'events[].message' --output text 2>/dev/null | tr '\t' '\n' | tail -40 || true
echo "exit code: $CODE ${REASON:-}"
[ "$CODE" = "0" ]
