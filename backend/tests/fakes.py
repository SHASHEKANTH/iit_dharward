"""Test doubles. Never importable from app/, so they can't be configured in production."""

import json
from typing import Any

from app.ai.provider import Options, Prompt, ProviderStatus, ProviderUnavailable


class ScriptedProvider:
    """Returns prepared answers in order and records every prompt it was sent."""

    name = "scripted-test"
    model = "test-model"

    def __init__(self, answers: list[Any], available: bool = True) -> None:
        self.answers = list(answers)
        self.available = available
        self.prompts: list[Prompt] = []

    async def status(self) -> ProviderStatus:
        if not self.available:
            return ProviderStatus(self.name, False, self.model, "Test provider is off.")
        return ProviderStatus(self.name, True, self.model, digest="sha256:test")

    async def complete_json(
        self, prompt: Prompt, schema: dict[str, Any], options: Options
    ) -> tuple[str, dict[str, Any]]:
        if not self.available:
            raise ProviderUnavailable("Test provider is off.")
        self.prompts.append(prompt)
        answer = self.answers.pop(0)
        return (answer if isinstance(answer, str) else json.dumps(answer)), {"model": self.model}
