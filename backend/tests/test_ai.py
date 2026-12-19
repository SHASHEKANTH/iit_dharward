"""AI adapter: validation, the single corrective retry, and the Ollama client."""

import json

import httpx
import pytest
from pydantic import BaseModel, Field

from app.ai.ollama import OllamaProvider
from app.ai.provider import InvalidOutput, Options, Prompt, ProviderUnavailable, generate
from tests.fakes import ScriptedProvider

PROMPT = Prompt(system="s", user="u", version="test-1")


class Answer(BaseModel):
    score: int = Field(ge=0, le=4)
    reason: str


@pytest.mark.anyio
async def test_valid_answer_is_returned_with_model_reference() -> None:
    ai = ScriptedProvider([{"score": 2, "reason": "ok"}])
    result = await generate(ai, PROMPT, Answer)
    assert result.value.score == 2
    assert result.model_ref["prompt_version"] == "test-1"
    assert result.model_ref["temperature"] == 0
    assert result.model_ref["attempt"] == 1


@pytest.mark.anyio
async def test_invalid_answer_is_retried_once_with_the_problems() -> None:
    ai = ScriptedProvider(["not json", {"score": 3, "reason": "fixed"}])
    result = await generate(ai, PROMPT, Answer)
    assert result.value.score == 3
    assert result.model_ref["attempt"] == 2
    assert "rejected" in ai.prompts[1].user


@pytest.mark.anyio
async def test_custom_validator_failure_counts_as_invalid() -> None:
    ai = ScriptedProvider([{"score": 9, "reason": "x"}, {"score": 4, "reason": "x"}])
    with pytest.raises(InvalidOutput):
        await generate(ai, PROMPT, Answer, validate=lambda a: ["no 4s"] if a.score == 4 else [])


@pytest.mark.anyio
async def test_two_bad_answers_raise() -> None:
    ai = ScriptedProvider(["{}", "{}"])
    with pytest.raises(InvalidOutput):
        await generate(ai, PROMPT, Answer)


def ollama(handler: httpx.MockTransport) -> OllamaProvider:
    return OllamaProvider(httpx.AsyncClient(transport=handler), "http://ollama.test", "m:7b")


@pytest.mark.anyio
async def test_ollama_status_reports_missing_service_and_model() -> None:
    def down(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refused")

    status = await ollama(httpx.MockTransport(down)).status()
    assert not status.available and "isn't running" in status.reason

    tags = httpx.MockTransport(lambda r: httpx.Response(200, json={"models": [{"name": "other"}]}))
    status = await ollama(tags).status()
    assert not status.available and "ollama pull m:7b" in status.reason

    ready = httpx.MockTransport(
        lambda r: httpx.Response(200, json={"models": [{"name": "m:7b", "digest": "abc"}]})
    )
    status = await ollama(ready).status()
    assert status.available and status.digest == "abc"


@pytest.mark.anyio
async def test_ollama_sends_schema_and_fixed_sampling() -> None:
    sent: dict = {}

    def chat(request: httpx.Request) -> httpx.Response:
        sent.update(json.loads(request.content))
        return httpx.Response(200, json={"model": "m:7b", "message": {"content": '{"a":1}'}})

    raw, meta = await ollama(httpx.MockTransport(chat)).complete_json(
        PROMPT, {"type": "object"}, Options()
    )
    assert raw == '{"a":1}' and meta["model"] == "m:7b"
    assert sent["format"] == {"type": "object"} and sent["stream"] is False
    assert sent["options"]["temperature"] == 0 and sent["options"]["seed"] == 7
    assert [m["role"] for m in sent["messages"]] == ["system", "user"]


@pytest.mark.anyio
async def test_ollama_errors_mean_unavailable() -> None:
    missing = httpx.MockTransport(lambda r: httpx.Response(404, json={"error": "model not found"}))
    with pytest.raises(ProviderUnavailable):
        await ollama(missing).complete_json(PROMPT, {}, Options())
