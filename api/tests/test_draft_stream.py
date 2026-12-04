import asyncio
import json
import threading
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from typing import Any
from unittest.mock import patch

import pytest
from starlette.requests import ClientDisconnect
from starlette.types import Message

from app import plans
from app.config import Settings
from app.fake_llm import LocalFakeLLM
from tests.fakes import FakeEmbedder, NameRedactor


async def verify(mode: str) -> None:
    released, closed = threading.Event(), threading.Event()
    stages, messages = [], []
    disconnect = asyncio.Event()

    @contextmanager
    def connect(_: Any) -> Iterator[object]:
        try:
            yield object()
        finally:
            closed.set()

    def draft(engine: Any, owner: str, req: Any, *, progress: Callable[[str], None]) -> None:
        progress("generation")
        assert released.wait(5)
        progress("verification")
        stages.append("verification")
        progress("persistence")
        stages.append("persistence")
        raise AssertionError("cancelled stream progressed")

    async def send(message: Message) -> None:
        body = message.get("body", b"").decode()
        if mode == "disconnect-write" and body.startswith(": keepalive"):
            raise OSError("closed synthetic socket")
        if body:
            messages.append(body)
        if mode == "disconnect-receive" and '"stage": "generation"' in body:
            disconnect.set()

    async def receive() -> Message:
        await disconnect.wait()
        return {"type": "http.disconnect"}

    request = plans.PlanRequest(template_id="bda", grade="1", skill="Common vowel teams")
    settings = Settings()
    with patch.multiple(
        plans,
        Engine=lambda *a, **k: object(),
        draft_plan=draft,
        guard=lambda *a: None,
        style_of=lambda *a: None,
        _DRAFT_SECONDS=0.25,
        _HEARTBEAT_SECONDS=0.015,
    ):
        response = await plans.draft_stream(
            request,
            "synthetic",
            settings,
            FakeEmbedder(),
            NameRedactor(),
            connect,
            lambda *a: LocalFakeLLM(),
        )
        try:
            await asyncio.wait_for(
                response(
                    {
                        "type": "http",
                        "asgi": {"spec_version": "2.4" if mode == "disconnect-write" else "2.3"},
                    },
                    receive,
                    send,
                ),
                1,
            )
        except ClientDisconnect:
            assert mode == "disconnect-write"
        finally:
            released.set()
        assert await asyncio.to_thread(closed.wait, 2), mode
    assert not stages, (mode, stages)
    if mode == "deadline":
        assert any(body.startswith(": keepalive") for body in messages)
        terminal = json.loads(messages[-1][6:])
        assert terminal["type"] == "error" and terminal["status"] == 504
        assert sum('"type": "error"' in body for body in messages) == 1
    else:
        assert not any('"type": "error"' in body or '"type": "result"' in body for body in messages)


@pytest.mark.parametrize("mode", ["deadline", "disconnect-receive", "disconnect-write"])
def test_draft_stops_before_the_next_stage_after_stream_ends(mode: str) -> None:
    asyncio.run(verify(mode))
