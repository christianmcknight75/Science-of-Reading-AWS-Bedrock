"""`make bedrock-check`: is the Hub's Claude access working? Read-only unless told otherwise.

  a) who am I (account and role only; never keys or tokens)
  b) read-only and free: which of the three subscribed models have inference profiles and
     foundation-model entries, in us-east-1 and us-east-2
  c) only with --invoke AND SOR_ALLOW_LIVE_MODEL_CALLS=1: one tiny Converse call per model

Run:  aws sso login --profile sor-dev  &&  make bedrock-check
"""

from __future__ import annotations

import argparse
import os
import re
import sys
import time
from collections.abc import Callable
from typing import Any

from .llm import access_denied_hint

DEFAULT_PROFILE = "sor-dev"
REGIONS = ("us-east-1", "us-east-2")
ALLOW_ENV = "SOR_ALLOW_LIVE_MODEL_CALLS"

# The three models the Hub subscribed us to (storefront, 2026-11-30): role, name, base model id,
# and the env var that carries the id we will call (an inference profile id or a model id).
MODELS: tuple[tuple[str, str, str, str], ...] = (
    (
        "generation",
        "Claude Sonnet 4.5",
        "anthropic.claude-sonnet-4-5-20250929-v1:0",
        "BEDROCK_GENERATION_MODEL_ID",
    ),
    (
        "claim check",
        "Claude Haiku 5.5",
        "anthropic.claude-haiku-5-5",
        "BEDROCK_CLAIM_CHECK_MODEL_ID",
    ),
    (
        "backup check",
        "Claude Haiku 4.5",
        "anthropic.claude-haiku-4-5-20251001-v1:0",
        "BEDROCK_BACKUP_CHECK_MODEL_ID",
    ),
)

SessionFactory = Callable[[str, str], Any]  # (profile, region) -> boto3-like session


def _session(profile: str, region: str) -> Any:
    import boto3

    return boto3.Session(profile_name=profile, region_name=region)


def role_from_arn(arn: str) -> str:
    """`arn:aws:sts::123:assumed-role/ROLE/session` -> ROLE (the session name can be a person)."""
    parts = arn.split(":", 5)[-1].split("/")
    return parts[1] if len(parts) > 1 else parts[0]


def _error(exc: Exception) -> tuple[str, str]:
    response = getattr(exc, "response", None)
    if isinstance(response, dict):
        err = response.get("Error", {})
        return str(err.get("Code", type(exc).__name__)), str(err.get("Message", ""))
    return type(exc).__name__, str(exc)


def who_am_i(session: Any, out: Callable[[str], None]) -> bool:
    try:
        ident = session.client("sts").get_caller_identity()
    except Exception as exc:  # noqa: BLE001
        code, _ = _error(exc)
        out(f"FAIL  Could not read your identity ({code}). Run: aws sso login --profile <profile>")
        return False
    out(f"Account: {ident.get('Account')}")
    out(f"Role:    {role_from_arn(str(ident.get('Arn', '')))}")
    return True


def _matches(base_id: str, text: str) -> bool:
    return text == base_id or text.endswith("." + base_id) or text.endswith("/" + base_id)


def list_models(
    make_session: SessionFactory, profile: str, out: Callable[[str], None]
) -> dict[str, list[str]]:
    """Read-only. Returns {base model id: [profile ids found, any region]}."""
    found: dict[str, list[str]] = {m[2]: [] for m in MODELS}
    for region in REGIONS:
        out(f"\n{region}")
        client = make_session(profile, region).client("bedrock")
        try:
            profiles = client.list_inference_profiles(maxResults=1000).get(
                "inferenceProfileSummaries", []
            )
        except Exception as exc:  # noqa: BLE001
            code, msg = _error(exc)
            out(f"  inference profiles: could not list ({code}) {_short(msg)}")
            profiles = []
        try:
            foundation = client.list_foundation_models(byProvider="Anthropic").get(
                "modelSummaries", []
            )
        except Exception as exc:  # noqa: BLE001
            code, msg = _error(exc)
            out(f"  foundation models: could not list ({code}) {_short(msg)}")
            foundation = []
        for _role, name, base, _env in MODELS:
            ps = [
                p
                for p in profiles
                if _matches(base, str(p.get("inferenceProfileId", "")))
                or any(_matches(base, str(m.get("modelArn", ""))) for m in p.get("models", []))
            ]
            fm = [m for m in foundation if m.get("modelId") == base]
            out(f"  {name} ({base})")
            if not ps and not fm:
                out("    not listed in this region")
            for p in ps:
                pid = str(p.get("inferenceProfileId"))
                found[base].append(pid)
                out(f"    profile {pid}  status={p.get('status')}  type={p.get('type')}")
            for m in fm:
                life = m.get("modelLifecycle", {}).get("status")
                kinds = ",".join(m.get("inferenceTypesSupported", []))
                out(f"    foundation model  status={life}  inference={kinds}")
    return found


_SESSION_ARN = re.compile(r"arn:aws:sts::\d+:assumed-role/[^\s]+")


def _short(msg: str) -> str:
    """Trim an AWS message and hide the caller's session ARN (it can end in an email address)."""
    msg = _SESSION_ARN.sub("<your session>", msg)
    return msg if len(msg) <= 160 else msg[:157] + "..."


def invoke_each(
    make_session: SessionFactory,
    profile: str,
    region: str,
    out: Callable[[str], None],
    env: dict[str, str] | None = None,
) -> bool:
    env = dict(os.environ) if env is None else env
    client = make_session(profile, region).client("bedrock-runtime")
    ok = True
    out(f"\nTiny live calls in {region} (maxTokens 20):")
    for role, name, _base, var in MODELS:
        model_id = env.get(var, "")
        if not model_id:
            out(f"  SKIP  {name} ({role}): set {var} to the profile id shown above")
            ok = False
            continue
        started = time.monotonic()
        try:
            resp = client.converse(
                modelId=model_id,
                messages=[{"role": "user", "content": [{"text": "Reply OK"}]}],
                inferenceConfig={"maxTokens": 20},
            )
        except Exception as exc:  # noqa: BLE001
            code, msg = _error(exc)
            ok = False
            if code == "AccessDeniedException":
                out(f"  DENIED  {name} {model_id}: {access_denied_hint(msg)}")
                out(f"          AWS said: {_short(msg)}")
            else:
                out(f"  FAIL  {name} {model_id}: {code} {_short(msg)}")
            continue
        usage = resp.get("usage", {})
        ms = int((time.monotonic() - started) * 1000)
        out(
            f"  OK    {name} {model_id}: {ms} ms, "
            f"{usage.get('inputTokens', 0)} in / {usage.get('outputTokens', 0)} out tokens"
        )
    return ok


def run(
    argv: list[str] | None = None,
    *,
    make_session: SessionFactory = _session,
    out: Callable[[str], None] = print,
    env: dict[str, str] | None = None,
) -> int:
    args = argparse.ArgumentParser(description=__doc__.splitlines()[0] if __doc__ else "")
    args.add_argument("--invoke", action="store_true", help="also make one tiny call per model")
    ns = args.parse_args(argv)
    environ = dict(os.environ) if env is None else env
    profile = environ.get("AWS_PROFILE") or DEFAULT_PROFILE
    out(f"AWS profile: {profile}")
    if not who_am_i(make_session(profile, REGIONS[0]), out):
        return 1
    list_models(make_session, profile, out)
    if not ns.invoke:
        out("\nRead-only check done. Tiny calls: SOR_ALLOW_LIVE_MODEL_CALLS=1 make bedrock-invoke")
        return 0
    if environ.get(ALLOW_ENV) != "1":
        out(f"\nNot calling models: --invoke needs {ALLOW_ENV}=1 (it costs a few cents).")
        return 2
    return (
        0
        if invoke_each(
            make_session, profile, environ.get("BEDROCK_REGION") or "us-east-1", out, environ
        )
        else 1
    )


if __name__ == "__main__":
    sys.exit(run())
