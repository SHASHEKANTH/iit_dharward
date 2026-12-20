"""Application settings, read from environment variables or backend/.env."""

from functools import lru_cache
from typing import Literal

from pydantic import SecretStr
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    environment: Literal["development", "test", "staging", "production"] = "development"
    api_prefix: str = "/api/v1"
    cors_origins: list[str] = ["http://localhost:5173"]

    # Supabase. The publishable key is safe to share; the secret key bypasses Row
    # Level Security and is used only for Auth admin calls (creating accounts).
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_secret_key: SecretStr = SecretStr("")
    recruiter_email_domain: str = "recruiters.hiskill.invalid"

    # AI. Ollama runs locally; nothing paid is required. "none" turns AI off.
    ai_provider: Literal["ollama", "none"] = "ollama"
    ollama_url: str = "http://localhost:11434"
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
