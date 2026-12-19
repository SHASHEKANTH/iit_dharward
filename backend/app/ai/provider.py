"""Provider-independent AI interface.

The model only ever turns text into JSON. It gets no tools, no SQL, no shell and
no network. Every response is parsed against a Pydantic schema and then checked
by a task-specific validator before anything is stored; invalid output is
retried once with the problems listed, then the call fails.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from time import perf_counter
from typing import Any, Protocol

from pydantic import BaseModel, ValidationError


class ProviderUnavailable(Exception):
    """The AI service can't be reached or lacks the model. Not the task's fault."""


class InvalidOutput(Exception):
    """The model's answer failed validation, even after one retry."""


@dataclass(frozen=True)
class ProviderStatus:
    provider: str
    available: bool
    model: str
    reason: str = ""
    digest: str = ""


@dataclass(frozen=True)
class Prompt:
    system: str
    user: str
    version: str


@dataclass(frozen=True)
class Options:
    temperature: float = 0.0
    seed: int = 7
    context_tokens: int = 8192


@dataclass
class Generated[T: BaseModel]:
    value: T
    model_ref: dict[str, Any] = field(default_factory=dict)


class AIProvider(Protocol):
    name: str
    model: str

    async def status(self) -> ProviderStatus: ...

    async def complete_json(
        self, prompt: Prompt, schema: dict[str, Any], options: Options
    ) -> tuple[str, dict[str, Any]]:
        """Returns the raw JSON text and provider metadata (model, digest, timings)."""
        ...


async def generate[T: BaseModel](
    provider: AIProvider,
    prompt: Prompt,
    schema: type[T],
    options: Options | None = None,
    validate: Callable[[T], list[str]] | None = None,
) -> Generated[T]:
    """Asks for JSON matching `schema`, validates it, and retries once on failure."""
    options = options or Options()
    json_schema = schema.model_json_schema()
    current = prompt
    problems: list[str] = []
    for attempt in (1, 2):
        started = perf_counter()
        raw, meta = await provider.complete_json(current, json_schema, options)
        try:
            value = schema.model_validate_json(raw)
            problems = validate(value) if validate else []
        except ValidationError as e:
            problems = [
                f"{'.'.join(str(p) for p in err['loc'])}: {err['msg']}" for err in e.errors()
            ]
        if not problems:
            return Generated(
                value=value,
                model_ref={
                    "provider": provider.name,
                    "model": meta.get("model", provider.model),
                    "digest": meta.get("digest", ""),
                    "prompt_version": prompt.version,
                    "temperature": options.temperature,
                    "seed": options.seed,
                    "attempt": attempt,
                    "seconds": round(perf_counter() - started, 2),
                },
            )
        current = Prompt(
            system=prompt.system,
            user=prompt.user
            + "\n\nYour previous answer was rejected for these reasons:\n- "
            + "\n- ".join(problems[:20])
            + "\nAnswer again with corrected JSON only.",
            version=prompt.version,
        )
    raise InvalidOutput("; ".join(problems[:10]))
