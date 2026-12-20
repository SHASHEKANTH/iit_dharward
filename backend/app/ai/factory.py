"""Builds the configured provider. Only real providers live here; the fake one
used by tests is in tests/ and can't be selected by configuration."""

from typing import Any

import httpx

from app.ai.ollama import OllamaProvider
from app.ai.provider import AIProvider, Options, Prompt, ProviderStatus, ProviderUnavailable
from app.core.config import Settings


class DisabledProvider:
    name = "none"
    model = ""

    def __init__(self, reason: str = "AI is turned off (AI_PROVIDER=none).") -> None:
        self.reason = reason

    async def status(self) -> ProviderStatus:
        return ProviderStatus(self.name, False, "", self.reason)

    async def complete_json(
        self, prompt: Prompt, schema: dict[str, Any], options: Options
    ) -> tuple[str, dict[str, Any]]:
        raise ProviderUnavailable("AI is not configured.")


def code_provider(settings: Settings, http: httpx.AsyncClient) -> AIProvider:
    if settings.ai_provider == "ollama":
        if not settings.ollama_url.strip():
            return DisabledProvider("Ollama is not configured (OLLAMA_URL is empty).")
        return OllamaProvider(http, settings.ollama_url, settings.ollama_model_code)
    return DisabledProvider()
