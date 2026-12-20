"""All stub records and simulated transports in this module are test-only."""

import asyncio
import json
from unittest.mock import AsyncMock
from uuid import uuid4

import httpx
import pymupdf
import pytest
from fastapi.testclient import TestClient

from app.ai.ollama import OllamaProvider
from app.ai.provider import InvalidOutput, ProviderUnavailable
from app.analysis.assessment import analyze, draft_exam
from app.core.security import Principal, current_principal
from app.core.supabase import get_supabase
from app.main import create_app

BASE = "/api/v1/assessments"
QUOTE = "Lists are mutable."


@pytest.mark.parametrize("mode", ["ok", "ungrounded", "unavailable"])
def test_ollama_contract(mode: str) -> None:
    calls = []

    def handler(req: httpx.Request) -> httpx.Response:
        calls.append(req.url.path)
        if mode == "unavailable":
            return httpx.Response(503)
        if req.url.path == "/api/tags":
            return httpx.Response(200, json={"models": [{"name": "test", "digest": "abc"}]})
        body = json.loads(req.content)
        assert body["format"]["properties"]["items"]
        assert QUOTE in body["messages"][1]["content"]
        items = [
            dict(
                prompt=f"Which is mutable? {i}",
                choices=["list", "int", "str", "tuple"],
                topic="Lists",
                correct="a",
                explanation=QUOTE,
                quote=QUOTE if mode == "ok" else "Absent statement",
                passage=0,
            )
            for i in range(4)
        ]
        return httpx.Response(
            200, json={"model": "test", "message": {"content": json.dumps({"items": items})}}
        )

    async def exercise() -> None:
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = OllamaProvider(client, "http://localhost", "test")
            items, model = await draft_exam(
                provider, [{"text": QUOTE}], "Python", "Technical", 4, 0
            )
            assert model["digest"] == "abc" and items[0]["options"][0]["id"] == "a"

    if mode == "ok":
        asyncio.run(exercise())
        assert calls == ["/api/tags", "/api/chat"]
    else:
        with pytest.raises(InvalidOutput if mode == "ungrounded" else ProviderUnavailable):
            asyncio.run(exercise())
        assert calls.count("/api/chat") == (2 if mode == "ungrounded" else 0)


def evidence(n: int = 4) -> dict:
    answers = [
        dict(
            id=str(i),
            skill_id="p",
            skill="Python",
            topic="Lists",
            prompt="Which is mutable?",
            options=[dict(id="a", text="list"), dict(id="b", text="int")],
            response={"choice": ["a" if i < 3 else "b"]} if i < n else None,
            correct=(i < 3) if i < n else None,
            score=int(i < 3 and i < n),
            max=1,
            domain="Technical",
            source="notes.txt",
            location="line one",
            model="test",
        )
        for i in range(4)
    ]
    score = dict(
        count=4,
        correct=min(n, 3),
        incorrect=max(n - 3, 0),
        unanswered=4 - n,
        percent=min(n, 3) * 25,
        score=min(n, 3),
        max=4,
    )
    result = dict(
        total=score,
        skills=[dict(**score, label="Python", skill_id="p", level=3 if n == 4 else None)],
        topics=[dict(**score, label="Lists")],
        min_items_for_level=4,
    )
    return dict(
        student="Student",
        attempts=[
            dict(
                id="attempt",
                title="Exam",
                mode="graded",
                submitted_at="2026-01-01",
                answers=answers,
                result=result,
            )
        ],
    )


def test_readiness_and_sample_size() -> None:
    job = dict(
        id="job",
        title="Engineer",
        job_skills=[
            dict(skill_id=k, min_level=3, requirement="required", skills={"name": k})
            for k in ("p", "s")
        ],
    )
    data = analyze(evidence(), job)
    assert data["job"]["percent"] == 100 and data["job"]["measured"] == 1
    assert data["job"]["requirements"][1]["status"] == "Unverified"
    assert data["skills"][0]["missed"] == ["Lists"]
    assert data["domains"]["Technical"] == dict(correct=3, answered=4, total=4)
    job["job_skills"][0]["min_level"] = 4
    assert analyze(evidence(), job)["job"]["percent"] == 0
    partial = analyze(evidence(1), job)
    assert partial["skills"][0]["label"] == "Insufficient evidence"
    assert partial["job"]["percent"] is None
    practice = evidence()
    practice["attempts"][0]["mode"] = "practice"
    assert analyze(practice, job)["job"]["percent"] is None
    broken = evidence()
    broken["attempts"][0]["answers"].pop()
    with pytest.raises(ValueError):
        analyze(broken, None)


def client_for(role: str, db: AsyncMock) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_supabase] = lambda: db
    app.dependency_overrides[current_principal] = lambda: Principal(
        str(uuid4()), role, "aal2", "caller"
    )
    return TestClient(app)


def test_report_authorization_empty_pdf_and_failure() -> None:
    db = AsyncMock()
    assert client_for("recruiter", db).get(BASE + "/report").status_code == 403
    db.rest_as.assert_not_called()
    client = client_for("student", db)
    assert client.get(BASE + "/admin").status_code == 403
    db.rest_as.return_value = {"student": "A", "attempts": []}
    assert client.get(BASE + "/report").json()["attempts"] == []
    assert client.get(BASE + "/report?pdf=true").status_code == 404
    db.rest_as.return_value = evidence()
    r = client.get(BASE + "/report?pdf=true")
    db.rest_as.assert_called_with("caller", "POST", "rpc/my_assessment_evidence", json={})
    assert r.headers["cache-control"] == "private, no-store"
    with pymupdf.open(stream=r.content, filetype="pdf") as doc:
        text = " ".join(page.get_text() for page in doc)
        assert "notes.txt" in text and "Lists" in text and "Strong" in text
    db.rest_as.side_effect = httpx.ConnectError("offline")
    assert client.get(BASE + "/report").status_code == 502


def test_upload_and_outage(monkeypatch: pytest.MonkeyPatch) -> None:
    db = AsyncMock()
    db.rest_as.return_value = [{"id": "doc", "filename": "test.txt"}]
    client = client_for("admin", db)
    r = client.post(BASE + "/materials?filename=test.txt&kind=paper", content=(QUOTE * 30).encode())
    assert r.status_code == 201
    row = db.rest_as.call_args.kwargs["json"]
    assert row["kind"] == "paper" and QUOTE in row["passages"][0]["text"]
    db.rest_as.side_effect = [[row], [{"name": "Python"}]]
    monkeypatch.setattr(
        "app.api.assessments.draft_exam", AsyncMock(side_effect=ProviderUnavailable("offline"))
    )
    r = client.post(
        BASE + "/generate",
        json=dict(
            material_id=str(uuid4()),
            skill_id=str(uuid4()),
            title="Test",
            domain="Technical",
            start=0,
            minutes=10,
            count=4,
        ),
    )
    assert r.status_code == 503 and r.json()["detail"] == "AI analysis temporarily unavailable."
    db.service_rpc.assert_not_called()


@pytest.mark.parametrize("authorized", [True, False])
def test_write_requires_current_material_access(
    monkeypatch: pytest.MonkeyPatch, authorized: bool
) -> None:
    db = AsyncMock()
    material = str(uuid4())
    db.rest_as.side_effect = [
        [{"passages": [{"text": QUOTE}]}],
        [{"name": "Python"}],
        [{"id": material}] if authorized else [],
    ]
    db.service_rpc.return_value = str(uuid4())
    model = {"model": "test", "digest": "test"}
    monkeypatch.setattr(
        "app.api.assessments.draft_exam", AsyncMock(return_value=([{"quote": QUOTE}], model))
    )
    r = client_for("admin", db).post(
        BASE + "/generate",
        json=dict(
            material_id=material,
            skill_id=str(uuid4()),
            title="Python",
            domain="Technical",
            minutes=15,
            count=4,
            start=0,
            p_model={"model": "untrusted"},
        ),
    )
    if authorized:
        assert r.status_code == 201
        name, args = db.service_rpc.call_args.args
        assert (
            name == "store_generated_exam"
            and args["p_material"] == material
            and args["p_model"] == model
        )
    else:
        assert r.status_code == 403
        db.service_rpc.assert_not_called()


def test_readiness_uses_caller_visible_job_only() -> None:
    db = AsyncMock()
    student = client_for("student", db)
    job_id = str(uuid4())
    db.rest_as.side_effect = [evidence(), []]
    assert student.get(BASE + "/report?job_id=" + job_id).status_code == 404
    assert db.rest_as.call_args.args == ("caller", "GET", "jobs")
    params = db.rest_as.call_args.kwargs["params"]
    assert params["id"] == "eq." + job_id and params["companies.status"] == "eq.verified"
    assert params["data_origin"] == "eq.live" and params["status"] == "eq.confirmed"
