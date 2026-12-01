"""`make bedrock-check` with a mocked boto3: no AWS call is ever made."""

from __future__ import annotations

from typing import Any

from app import bedrock_check as bc

SONNET = "anthropic.claude-sonnet-4-5-20250929-v1:0"
HAIKU55 = "anthropic.claude-haiku-5-5"
HAIKU45 = "anthropic.claude-haiku-4-5-20251001-v1:0"


class ClientError(Exception):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(code)
        self.response = {"Error": {"Code": code, "Message": message}}


class FakeClient:
    def __init__(self, kind: str, region: str, world: dict[str, Any]) -> None:
        self.kind, self.region, self.world = kind, region, world
        self.converse_calls: list[dict[str, Any]] = []

    def get_caller_identity(self) -> dict[str, Any]:
        self.world["calls"].append("sts")
        return {
            "Account": "123456789012",
            "Arn": "arn:aws:sts::123456789012:assumed-role/msaih_IsbUsersPS/someone@example.org",
            "UserId": "SECRET-USER-ID",
        }

    def list_inference_profiles(self, **_: Any) -> dict[str, Any]:
        self.world["calls"].append("list_inference_profiles")
        return {"inferenceProfileSummaries": self.world["profiles"].get(self.region, [])}

    def list_foundation_models(self, **_: Any) -> dict[str, Any]:
        self.world["calls"].append("list_foundation_models")
        return {"modelSummaries": self.world["foundation"].get(self.region, [])}

    def converse(self, **kw: Any) -> dict[str, Any]:
        self.world["calls"].append("converse")
        self.world["converse"].append(kw)
        err = self.world["errors"].get(kw["modelId"])
        if err:
            raise err
        return {"usage": {"inputTokens": 9, "outputTokens": 1}}


class FakeSession:
    def __init__(self, profile: str, region: str, world: dict[str, Any]) -> None:
        self.profile, self.region, self.world = profile, region, world
        world["profiles_used"].append(profile)

    def client(self, kind: str) -> FakeClient:
        return FakeClient(kind, self.region, self.world)


def world() -> dict[str, Any]:
    return {
        "calls": [],
        "converse": [],
        "profiles_used": [],
        "errors": {},
        "profiles": {
            "us-east-1": [
                {
                    "inferenceProfileId": f"us.{SONNET}",
                    "status": "ACTIVE",
                    "type": "SYSTEM_DEFINED",
                    "models": [
                        {"modelArn": f"arn:aws:bedrock:us-east-1::foundation-model/{SONNET}"}
                    ],
                },
                {
                    "inferenceProfileId": "us.anthropic.claude-other",
                    "status": "ACTIVE",
                    "models": [],
                },
            ]
        },
        "foundation": {
            "us-east-1": [
                {
                    "modelId": HAIKU55,
                    "modelLifecycle": {"status": "ACTIVE"},
                    "inferenceTypesSupported": ["ON_DEMAND"],
                },
                {"modelId": "anthropic.claude-unrelated", "modelLifecycle": {"status": "ACTIVE"}},
            ]
        },
    }


def run(w: dict[str, Any], argv: list[str], env: dict[str, str]) -> tuple[int, str]:
    lines: list[str] = []
    code = bc.run(
        argv,
        make_session=lambda profile, region: FakeSession(profile, region, w),
        out=lines.append,
        env=env,
    )
    return code, "\n".join(lines)


def test_read_only_check_prints_account_and_role_filters_models_and_never_invokes() -> None:
    w = world()
    code, text = run(w, [], {})
    assert code == 0
    assert "Account: 123456789012" in text and "Role:    msaih_IsbUsersPS" in text
    assert "SECRET-USER-ID" not in text and "someone@example.org" not in text
    assert f"profile us.{SONNET}  status=ACTIVE" in text
    assert "foundation model  status=ACTIVE" in text
    assert "claude-other" not in text and "claude-unrelated" not in text  # filtered to the three
    assert "us-east-1" in text and "us-east-2" in text and "not listed in this region" in text
    assert "converse" not in w["calls"]
    assert set(w["profiles_used"]) == {"sor-dev"}  # default profile


def test_aws_profile_env_is_used() -> None:
    w = world()
    run(w, [], {"AWS_PROFILE": "other"})
    assert set(w["profiles_used"]) == {"other"}


def test_invoke_is_refused_without_the_allow_flag() -> None:
    w = world()
    code, text = run(w, ["--invoke"], {})
    assert code == 2 and "SOR_ALLOW_LIVE_MODEL_CALLS=1" in text
    assert "converse" not in w["calls"]


def test_invoke_makes_one_tiny_call_per_model_and_prints_usage() -> None:
    w = world()
    env = {
        "SOR_ALLOW_LIVE_MODEL_CALLS": "1",
        "BEDROCK_GENERATION_MODEL_ID": "g",
        "BEDROCK_CLAIM_CHECK_MODEL_ID": "c",
        "BEDROCK_BACKUP_CHECK_MODEL_ID": "b",
    }
    code, text = run(w, ["--invoke"], env)
    assert code == 0 and w["calls"].count("converse") == 3
    assert [c["modelId"] for c in w["converse"]] == ["g", "c", "b"]
    assert all(c["inferenceConfig"] == {"maxTokens": 20} for c in w["converse"])
    assert all(c["messages"][0]["content"][0]["text"] == "Reply OK" for c in w["converse"])
    assert "9 in / 1 out tokens" in text and " ms" in text


def test_invoke_skips_models_without_an_id_instead_of_guessing() -> None:
    w = world()
    code, text = run(w, ["--invoke"], {"SOR_ALLOW_LIVE_MODEL_CALLS": "1"})
    assert code == 1 and "SKIP" in text and "BEDROCK_GENERATION_MODEL_ID" in text
    assert "converse" not in w["calls"]


def test_access_denied_says_which_kind() -> None:
    cases = {
        "with an explicit deny in a service control policy": "SCP",
        "no permissions boundary allows bedrock:InvokeModel": "permissions boundary",
        "You don't have access to the model with the specified model ID.": "no access to the model",
        "model is not available in this region": "region",
    }
    for message, expected in cases.items():
        w = world()
        w["errors"]["g"] = ClientError("AccessDeniedException", message)
        env = {"SOR_ALLOW_LIVE_MODEL_CALLS": "1", "BEDROCK_GENERATION_MODEL_ID": "g"}
        code, text = run(w, ["--invoke"], env)
        assert code == 1 and "DENIED" in text and expected in text, (message, text)


def test_identity_failure_stops_early_without_other_calls() -> None:
    w = world()

    class Boom(FakeClient):
        def get_caller_identity(self) -> dict[str, Any]:
            raise ClientError("ExpiredToken", "expired")

    class S(FakeSession):
        def client(self, kind: str) -> FakeClient:
            return Boom(kind, self.region, self.world)

    lines: list[str] = []
    code = bc.run([], make_session=lambda p, r: S(p, r, w), out=lines.append, env={})
    assert code == 1 and "aws sso login" in "\n".join(lines)
    assert "list_inference_profiles" not in w["calls"]


def test_role_from_arn() -> None:
    assert bc.role_from_arn("arn:aws:sts::1:assumed-role/R/me") == "R"


def test_error_text_never_shows_the_session_arn_or_email() -> None:
    msg = (
        "User: arn:aws:sts::123456789012:assumed-role/Role/someone@example.org "
        "is not authorized to perform: bedrock:ListInferenceProfiles"
    )
    out = bc._short(msg)
    assert "someone@example.org" not in out and "<your session>" in out
