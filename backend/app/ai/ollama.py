"""Ollama provider: a local model server on http://localhost:11434."""

from typing import Any

import httpx

from app.ai.provider import Options, Prompt, ProviderStatus, ProviderUnavailable


class OllamaProvider:
    name = "ollama"

    def __init__(self, http: httpx.AsyncClient, base_url: str, model: str) -> None:
        self.http = http
        self.base = base_url.rstrip("/")
        self.model = model

    async def status(self) -> ProviderStatus:
        try:
            response = await self.http.get(f"{self.base}/api/tags", timeout=5)
            response.raise_for_status()
            models = response.json().get("models", [])
        except (httpx.HTTPError, ValueError):
            return ProviderStatus(
                self.name, False, self.model, f"Ollama isn't running at {self.base}."
            )
        for m in models:
            if m.get("name") == self.model or m.get("model") == self.model:
                return ProviderStatus(self.name, True, self.model, digest=m.get("digest", ""))
        return ProviderStatus(
            self.name,
            False,
            self.model,
            f"Ollama is running but the model {self.model} isn't installed. "
            f"Run: ollama pull {self.model}",
        )

    async def complete_json(
        self, prompt: Prompt, schema: dict[str, Any], options: Options
    ) -> tuple[str, dict[str, Any]]:
        body = {
            "model": self.model,
            "stream": False,
            "format": schema,
            "messages": [
                {"role": "system", "content": prompt.system},
                {"role": "user", "content": prompt.user},
            ],
            "options": {
                "temperature": options.temperature,
                "seed": options.seed,
                "num_ctx": options.context_tokens,
            },
        }
        try:
            response = await self.http.post(f"{self.base}/api/chat", json=body)
        except httpx.HTTPError as e:
            raise ProviderUnavailable(f"Ollama couldn't be reached: {e}") from e
        if response.status_code == 404:
            raise ProviderUnavailable(f"The model {self.model} isn't installed in Ollama.")
        if response.status_code >= 400:
            raise ProviderUnavailable(f"Ollama returned HTTP {response.status_code}.")
        data = response.json()
        content = data.get("message", {}).get("content", "")
        meta = {
            "model": data.get("model", self.model),
            "eval_tokens": data.get("eval_count"),
            "prompt_tokens": data.get("prompt_eval_count"),
        }
        return content, meta
