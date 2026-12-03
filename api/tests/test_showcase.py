"""Offline regression tests for the external-provider boundaries."""

import io
import json
import secrets
import time
from email.message import Message
from typing import Any
from urllib.error import HTTPError
from urllib.request import Request
from uuid import uuid4

import jwt
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app import gemini, qa, supabase_auth
from app.auth import LazyDb, auth_db
from app.config import Settings, get_settings
from app.db import get_conn
from app.llm import DailyCapReached, LLMError, ToolSpec
from app.main import app
from tests.dbfix import NoCommit, db  # noqa: F401
from tests.fakes import NameRedactor


def settings(**overrides: Any) -> Settings:
    values = {
        "auth_mode": "supabase",
        "llm_mode": "gemini",
        "supabase_url": "https://testproject.supabase.co",
        "supabase_publishable_key": "sb_publishable_example",
        "database_url": "postgresql://api.testproject@aws-0-region.pooler.supabase.com:5432/"
        "postgres?sslmode=verify-full",
    }
    return Settings(**(values | overrides))


def test_showcase_forces_aws_speech_off_and_rejects_other_databases() -> None:
    config = settings(speech_enabled=True, voice_input_enabled=True)
    assert not config.speech_enabled
    assert not config.voice_input_enabled
    with pytest.raises(ValidationError, match="matching Supabase"):
        settings(database_url="postgresql://localhost/postgres")
    with pytest.raises(ValidationError, match="matching Supabase"):
        settings(database_url=config.database_url + "&sslmode=")
    with pytest.raises(ValidationError, match="matching Supabase"):
        settings(database_url=config.database_url + "&host=other.example.test")
    with pytest.raises(ValidationError, match="requires approval"):
        settings(qa_enabled=True)
    with pytest.raises(ValidationError, match="Showcase requires Gemini"):
        settings(llm_mode="bedrock")


def test_gemini_reserves_even_a_rejected_call_and_does_not_retry(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    calls: list[str] = []

    def reject(request: Request, *, timeout: int) -> Any:
        assert calls == ["reserved"]
        assert "secret" not in request.full_url
        calls.append("sent")
        raise HTTPError(request.full_url, 429, "quota", Message(), None)

    monkeypatch.setattr(gemini, "open_request", reject)
    model = gemini.GeminiLLM("gemini-example", "secret", lambda: calls.append("reserved"))
    with pytest.raises(DailyCapReached):
        model.converse(
            model_id="gemini-example",
            system="rules",
            user="phonics",
            max_tokens=20,
            tool=ToolSpec("answer", "answer the question", {"type": "object"}),
        )
    assert calls == ["reserved", "sent"]


def test_gemini_handles_structured_results_and_rejects_blocked_output(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    candidate = {
        "finishReason": "STOP",
        "content": {"parts": [{"text": '{"checks": []}'}]},
    }

    def respond(request: Request, *, timeout: int) -> io.BytesIO:
        assert isinstance(request.data, bytes)
        payload = json.loads(request.data)
        assert payload["generationConfig"]["responseJsonSchema"] == {"type": "object"}
        assert len(payload["safetySettings"]) == 4
        return io.BytesIO(json.dumps({"candidates": [candidate]}).encode())

    monkeypatch.setattr(gemini, "open_request", respond)
    model = gemini.GeminiLLM("gemini-example", "test-key", lambda: None)

    def converse() -> dict[str, Any] | None:
        return model.converse(
            model_id="gemini-example",
            system="rules",
            user="phonics",
            max_tokens=20,
            tool=ToolSpec("check", "verify citations", {"type": "object"}),
        ).tool_input

    assert converse() == {"checks": []}
    candidate["finishReason"] = "SAFETY"
    with pytest.raises(LLMError, match="blocked"):
        converse()


def test_provider_verified_email_is_required_and_metadata_is_ignored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    config = settings()
    subject = "22222222-2222-4222-8222-222222222222"
    user = {"id": subject, "email": "DEMO@example.test", "user_metadata": {"role": "admin"}}
    token = jwt.encode(
        {
            "sub": subject,
            "aud": "authenticated",
            "role": "authenticated",
            "iss": config.supabase_url + "/auth/v1",
            "exp": int(time.time()) + 300,
        },
        secrets.token_bytes(32),
        algorithm="HS256",
    )

    def respond(request: Request, *, timeout: int) -> io.BytesIO:
        assert request.full_url == config.supabase_url + "/auth/v1/user"
        return io.BytesIO(json.dumps(user).encode())

    monkeypatch.setattr(supabase_auth, "open_request", respond)
    with pytest.raises(HTTPException) as missing:
        supabase_auth.verify_user(token, config)
    assert missing.value.status_code == 401

    user["email_confirmed_at"] = "confirmed"
    verified = supabase_auth.verify_user(token, config)
    assert verified["sub"] == subject
    assert verified["showcase_email"] == "demo@example.test"
    assert "role" not in verified


def test_showcase_isolates_teacher_data_and_enforces_database_roles(
    db: Any, monkeypatch: pytest.MonkeyPatch
) -> None:
    config = settings()
    alice, bob = str(uuid4()), str(uuid4())

    def verified_subject(token: str, _: Settings) -> dict[str, Any]:
        assert token in {alice, bob}
        return {
            "sub": token,
            "showcase_email": f"{token}@example.test",
            "username": "shared-name",
            "role": "admin",
            "jti": token,
            "exp": int(time.time()) + 300,
        }

    monkeypatch.setattr("app.auth.verify_user", verified_subject)
    monkeypatch.setitem(app.dependency_overrides, get_settings, lambda: config)
    monkeypatch.setitem(app.dependency_overrides, qa.conn_dep, lambda: NoCommit(db))
    monkeypatch.setitem(app.dependency_overrides, get_conn, lambda: NoCommit(db))
    monkeypatch.setitem(app.dependency_overrides, auth_db, lambda: LazyDb("", NoCommit(db)))
    monkeypatch.setitem(app.dependency_overrides, qa.get_redact, NameRedactor)
    with TestClient(app) as client:
        a = {"Authorization": f"Bearer {alice}"}
        b = {"Authorization": f"Bearer {bob}"}
        created = client.post("/api/classes", headers=a, json={"name": "Grade one", "grade": "1"})
        assert created.status_code == 201, created.text
        class_id = created.json()["id"]
        plan = db.execute(
            """INSERT INTO lesson_plans
               (owner, group_id, template_id, title, grade, skill, minutes, content, saved)
               VALUES (%s, %s, 'bda', 'Phonics lesson', '1', 'blending', 20, %s::jsonb, true)
               RETURNING id""",
            (
                alice,
                class_id,
                json.dumps({
                    "sections": [],
                    "adaptations": [],
                    "evidence_label": "No research",
                    "research_says": [],
                    "sources": [],
                }),
            ),
        ).fetchone()
        saved = db.execute(
            """INSERT INTO saved_items (owner, kind, title, payload)
               VALUES (%s, 'answer', 'Blending answer', '{"short_answer": "Practice blending."}')
               RETURNING id""",
            (alice,),
        ).fetchone()
        db.execute("INSERT INTO activity_events (owner, kind) VALUES (%s, 'question')", (alice,))

        class_url = f"/api/classes/{class_id}"
        plan_url = f"/api/lesson-plans/{plan['id']}"
        saved_url = f"/api/saved-items/{saved['id']}"
        for url in (class_url, plan_url, saved_url):
            owner_response = client.get(url, headers=a)
            assert owner_response.status_code == 200, owner_response.text
            assert client.get(url, headers=b).status_code == 404
        for url in (class_url, plan_url):
            assert client.delete(url, headers=b).status_code == 404
            assert client.get(url, headers=a).status_code == 200
        assert client.get("/api/classes", headers=b).json() == []
        assert client.get("/api/lesson-plans", headers=b).json() == []
        assert client.get("/api/saved-items", headers=b).json()["items"] == []
        assert client.get("/api/me/activity", headers=a).json()["questions_total"] == 1
        assert client.get("/api/me/activity", headers=b).json()["questions_total"] == 0

        assert client.get("/api/auth/me", headers=b).json()["role"] == "teacher"
        assert client.get("/admin/sources", headers=b).status_code == 403
        db.execute("UPDATE users SET role = 'admin' WHERE user_id = %s", (alice,))
        assert client.get("/admin/sources", headers=a).status_code == 200
        assert client.post("/api/auth/sign-out", headers=a).status_code == 204
        assert client.get("/api/auth/me", headers=a).status_code == 401
        assert client.get("/api/auth/me", headers=b).status_code == 200
        db.execute("UPDATE users SET status = 'disabled' WHERE user_id = %s", (bob,))
        assert client.get("/api/auth/me", headers=b).status_code == 403
