"""Hosting configuration: env-only CORS, Ollama URL and PORT handling."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def clean_env(monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("CORS_ORIGINS", "OLLAMA_URL", "PORT", "HOST", "ENVIRONMENT"):
        monkeypatch.delenv(name, raising=False)


def test_no_hardcoded_local_urls_or_origins(monkeypatch: pytest.MonkeyPatch) -> None:
    clean_env(monkeypatch)
    settings = Settings(_env_file=None)
    assert settings.cors_origins == []
    assert settings.ollama_url == ""
    assert settings.host == "0.0.0.0"  # noqa: S104
    assert settings.port == 8000


def test_cors_origins_are_read_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clean_env(monkeypatch)
    monkeypatch.setenv(
        "CORS_ORIGINS", "https://app.example.com/, https://www.example.com"
    )
    assert Settings(_env_file=None).cors_origins == [
        "https://app.example.com",
        "https://www.example.com",
    ]
    monkeypatch.setenv("CORS_ORIGINS", '["https://app.example.com"]')
    assert Settings(_env_file=None).cors_origins == ["https://app.example.com"]


def test_port_and_host_are_read_from_env(monkeypatch: pytest.MonkeyPatch) -> None:
    clean_env(monkeypatch)
    monkeypatch.setenv("PORT", "9090")
    monkeypatch.setenv("HOST", "127.0.0.1")
    settings = Settings(_env_file=None)
    assert settings.port == 9090
    assert settings.host == "127.0.0.1"


def test_production_requires_cors_origins(monkeypatch: pytest.MonkeyPatch) -> None:
    clean_env(monkeypatch)
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        Settings(_env_file=None, environment="production")
    settings = Settings(
        _env_file=None, environment="production", cors_origins=["https://app.example.com"]
    )
    assert settings.cors_origins == ["https://app.example.com"]


def test_wildcard_cors_origin_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    clean_env(monkeypatch)
    with pytest.raises(ValidationError, match="not allowed"):
        Settings(_env_file=None, cors_origins=["*"])


def test_bad_cors_json_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    clean_env(monkeypatch)
    monkeypatch.setenv("CORS_ORIGINS", '["https://app.example.com"')
    with pytest.raises(ValidationError, match="CORS_ORIGINS"):
        Settings(_env_file=None)
