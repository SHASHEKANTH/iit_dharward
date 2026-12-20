import httpx
import pytest

from app import __version__
from app.core.config import get_settings
from app.main import app, create_app


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.mark.anyio
async def test_health_reports_ok() -> None:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": __version__}


@pytest.mark.anyio
async def test_unknown_path_is_404() -> None:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/api/v1/does-not-exist")
    assert response.status_code == 404


@pytest.mark.anyio
async def test_cors_allows_only_configured_frontend_origin(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("CORS_ORIGINS", '["https://frontend.example"]')
    get_settings.cache_clear()
    test_app = create_app()
    try:
        transport = httpx.ASGITransport(app=test_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            allowed = await client.get(
                "/api/v1/health", headers={"Origin": "https://frontend.example"}
            )
            other = await client.get(
                "/api/v1/health", headers={"Origin": "https://evil.example"}
            )
        assert allowed.headers.get("access-control-allow-origin") == "https://frontend.example"
        assert "access-control-allow-origin" not in other.headers
    finally:
        monkeypatch.delenv("CORS_ORIGINS", raising=False)
        get_settings.cache_clear()


@pytest.mark.anyio
async def test_unconfigured_cors_has_no_default_origin() -> None:
    get_settings.cache_clear()
    try:
        test_app = create_app()
        transport = httpx.ASGITransport(app=test_app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get(
                "/api/v1/health", headers={"Origin": "https://frontend.example"}
            )
        assert "access-control-allow-origin" not in response.headers
    finally:
        get_settings.cache_clear()
