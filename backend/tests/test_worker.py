"""The background worker against a mock Supabase (REST, RPC and Storage)."""

import json
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.analysis.extract import Ocr
from app.core.config import Settings
from app.core.supabase import Supabase
from app.tasks.worker import Worker
from tests.fakes import ScriptedProvider

SECRET = "sb_secret_test"  # noqa: S105 - fake value for the mock transport
PROJECT = "11111111-1111-1111-1111-111111111111"
FILE = "22222222-2222-2222-2222-222222222222"
PY = "33333333-3333-3333-3333-333333333333"


class FakeSupabase:
    def __init__(self, task_type: str | None, project: bool = True) -> None:
        self.task_type = task_type
        self.project = project
        self.rpcs: list[tuple[str, dict[str, Any]]] = []
        self.keys: set[str] = set()

    def rpc(self, name: str) -> dict[str, Any]:
        return next(args for n, args in self.rpcs if n == name)

    def names(self) -> list[str]:
        return [n for n, _ in self.rpcs]

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.keys.add(request.headers.get("apikey", ""))
        path = request.url.path
        if path.startswith("/rest/v1/rpc/"):
            name = path.rsplit("/", 1)[-1]
            self.rpcs.append((name, json.loads(request.content)))
            if name == "worker_expire_attempts":
                return httpx.Response(200, json=2)
            if name == "worker_claim":
                if not self.task_type:
                    return httpx.Response(200, json=[])
                task = {"id": "t1", "type": self.task_type, "subject_id": PROJECT}
                return httpx.Response(200, json=[task])
            return httpx.Response(200, json=None)
        if path == "/rest/v1/projects":
            row = {
                "id": PROJECT,
                "title": "Library",
                "problem": "Loans",
                "team_size": 1,
                "personal_contribution": "All of it",
                "repository_url": None,
                "technologies": ["Flask"],
                "status": "submitted",
            }
            return httpx.Response(200, json=[row] if self.project else [])
        if path == "/rest/v1/project_files":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": FILE,
                        "file_name": "app.py",
                        "storage_key": "u/p/app.py",
                        "bytes": 40,
                        "is_contribution": True,
                    },
                    {
                        "id": "f2",
                        "file_name": "gone.py",
                        "storage_key": "u/p/gone.py",
                        "bytes": 10,
                        "is_contribution": True,
                    },
                ],
            )
        if path == "/storage/v1/object/project-files/u/p/app.py":
            return httpx.Response(
                200, content=b"from flask import Flask\ndef borrow(book):\n    pass\n"
            )
        if path == "/rest/v1/skills":
            return httpx.Response(
                200,
                json=[
                    {"name": "Flask", "skill_aliases": []},
                    {"name": "Python", "skill_aliases": [{"alias": "py"}]},
                ],
            )
        if path == "/rest/v1/project_skills":
            return httpx.Response(200, json=[{"skill_id": PY, "skills": {"name": "Python"}}])
        if path == "/rest/v1/evidence_chunks":
            return httpx.Response(
                200,
                json=[
                    {
                        "id": "chunk-1",
                        "path": "app.py",
                        "page": None,
                        "line_start": 1,
                        "line_end": 3,
                        "is_contribution": True,
                        "content": "def borrow(book):\n    pass",
                    }
                ],
            )
        if path == "/rest/v1/project_extractions":
            return httpx.Response(200, json=[{"signals": {"languages": {"Python": 3}}}])
        return httpx.Response(404, json={"message": "not found"})


def worker(fake: FakeSupabase, ai: ScriptedProvider) -> Worker:
    settings = Settings(
        supabase_url="https://db.test",
        supabase_publishable_key="pub",
        supabase_secret_key=SecretStr(SECRET),
    )
    http = httpx.AsyncClient(transport=httpx.MockTransport(fake.handler))
    return Worker(Supabase(settings, http), ai, http, settings, Ocr("Z:/missing"), "test")


GOOD = {
    "summary": "A Flask loans API.",
    "findings": [
        {
            "aspect": "skill",
            "kind": "observation",
            "skill": "Python",
            "statement": "Defines functions",
            "explanation": "borrow() exists",
            "suggested_level": 1,
            "confidence": "moderate",
            "confidence_reason": "One file",
            "sources": [{"passage": 1, "quote": "def borrow(book)"}],
        }
    ],
}


@pytest.mark.anyio
async def test_empty_queue() -> None:
    fake = FakeSupabase(None)
    assert await worker(fake, ScriptedProvider([])).run_once() is False


@pytest.mark.anyio
async def test_extraction_saves_located_passages_and_signals() -> None:
    fake = FakeSupabase("evidence_extract")
    assert await worker(fake, ScriptedProvider([])).run_once() is True
    result = fake.rpc("worker_complete_extraction")["p_result"]
    (chunk,) = result["chunks"]
    assert chunk["file_id"] == FILE and chunk["source_kind"] == "file"
    assert (chunk["line_start"], chunk["line_end"]) == (1, 3) and chunk["is_contribution"]
    assert result["files_read"] == 1
    assert result["skipped"] == [{"path": "gone.py", "reason": "Couldn't be downloaded (404)"}]
    assert result["signals"]["languages"] == {"Python": 3}
    assert result["signals"]["library_matches"] == ["Flask", "Python"]
    assert fake.keys == {SECRET}


@pytest.mark.anyio
async def test_analysis_waits_while_ai_is_down() -> None:
    fake = FakeSupabase("project_analysis")
    ai = ScriptedProvider([], available=False)
    await worker(fake, ai).run_once()
    assert "worker_defer" in fake.names() and "worker_fail" not in fake.names()
    assert "Waiting for the AI service" in fake.rpc("worker_defer")["p_reason"]
    assert ai.prompts == []


@pytest.mark.anyio
async def test_analysis_saves_validated_findings() -> None:
    fake = FakeSupabase("project_analysis")
    await worker(fake, ScriptedProvider([GOOD])).run_once()
    result = fake.rpc("worker_complete_analysis")["p_result"]
    (f,) = result["findings"]
    assert f["skill_id"] == PY and f["source_refs"][0]["chunk_id"] == "chunk-1"
    assert result["model_ref"]["digest"] == "sha256:test"


@pytest.mark.anyio
async def test_invalid_ai_output_fails_without_saving() -> None:
    fake = FakeSupabase("project_analysis")
    bad = GOOD | {"findings": [GOOD["findings"][0] | {"skill": "Java"}]}
    await worker(fake, ScriptedProvider([bad, bad])).run_once()
    assert "worker_complete_analysis" not in fake.names()
    assert fake.rpc("worker_fail")["p_retryable"] is False


@pytest.mark.anyio
async def test_unexpected_errors_are_retried_with_a_safe_message() -> None:
    fake = FakeSupabase("evidence_extract", project=False)
    await worker(fake, ScriptedProvider([])).run_once()
    failed = fake.rpc("worker_fail")
    assert failed["p_retryable"] is True and failed["p_error"] == "The project no longer exists"


@pytest.mark.anyio
async def test_expired_attempts_are_submitted_with_the_secret_key() -> None:
    fake = FakeSupabase(None)
    w = worker(fake, ScriptedProvider([]))
    assert await w.expire_attempts() == 2
    assert fake.names() == ["worker_expire_attempts"]
    assert fake.keys == {SECRET}
