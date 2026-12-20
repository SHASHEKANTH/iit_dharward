"""Application settings, read from environment variables or backend/.env."""

import json
from functools import lru_cache
from typing import Annotated, Literal

from pydantic import SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "staging", "production"] = "development"
    api_prefix: str = "/api/v1"
    # Host and port for `python -m app`. Hosting platforms usually set PORT.
    host: str = "0.0.0.0"  # noqa: S104 - containers need all interfaces; HOST can restrict it.
    port: int = 8000

    # Browser origins allowed by CORS. There is no built-in origin: CORS_ORIGINS
    # must be set in the environment. Accepts a JSON list or comma-separated list.
    cors_origins: Annotated[list[str], NoDecode] = []

    # Supabase. The publishable key is safe to share; the secret key bypasses Row
    # Level Security and is used only for Auth admin calls (creating accounts).
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_secret_key: SecretStr = SecretStr("")
    recruiter_email_domain: str = "recruiters.hiskill.invalid"

    # AI. "none" turns AI off. Ollama needs OLLAMA_URL from the environment.
    ai_provider: Literal["ollama", "none"] = "ollama"
    ollama_url: str = ""
    ollama_model_code: str = "qwen2.5-coder:7b"
    ollama_timeout_seconds: float = 300
    # Document processing. Leave empty to find `tesseract` on PATH.
    tesseract_cmd: str = ""
    ocr_languages: str = "eng+hin+kan"
    # Optional: raises GitHub's limit for reading public repositories from 60 to
    # 5,000 requests an hour. A token with no scopes is enough.
    github_token: SecretStr = SecretStr("")
    worker_poll_seconds: float = 5
    # Job market: free keys from https://developer.adzuna.com. Empty = not connected.
    adzuna_app_id: str = ""
    adzuna_app_key: SecretStr = SecretStr("")
    adzuna_country: Literal["in", "gb", "us"] = "in"

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _read_origins(cls, value: object) -> object:
        if not isinstance(value, str):
            return value
        raw = value.strip()
        if not raw:
            return []
        if raw.startswith("["):
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError as exc:
                raise ValueError(
                    "CORS_ORIGINS must be a JSON list or comma-separated origins"
                ) from exc
            if not isinstance(parsed, list) or not all(isinstance(item, str) for item in parsed):
                raise ValueError("CORS_ORIGINS must be a JSON list of origins")
            return parsed
        return [part.strip() for part in raw.split(",") if part.strip()]

    @field_validator("cors_origins")
    @classmethod
    def _clean_origins(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        for origin in value:
            item = origin.strip().rstrip("/")
            if not item:
                continue
            if item == "*":
                raise ValueError("List each frontend origin in CORS_ORIGINS; '*' is not allowed")
            cleaned.append(item)
        return cleaned

    @model_validator(mode="after")
    def _production_origins(self) -> "Settings":
        if self.environment == "production" and not self.cors_origins:
            raise ValueError(
                "Set CORS_ORIGINS to your frontend origin before starting in production"
            )
        return self

    @property
    def supabase_ready(self) -> bool:
        return bool(
            self.supabase_url
            and self.supabase_publishable_key
            and self.supabase_secret_key.get_secret_value()
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
