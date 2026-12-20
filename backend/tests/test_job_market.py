"""Job market: the Adzuna client and the API endpoint, against mock transports."""

import base64
import json
from collections.abc import AsyncIterator, Callable
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.api.job_market import market_http
from app.core.config import Settings
from app.core.supabase import Supabase, get_supabase
from app.jobs import market
from app.main import create_app

APP_ID = "test-id"
APP_KEY = "test-key"  # fake value for the mock transport
STUDENT = "00000000-0000-0000-0000-0000000000s1"

RESULT = {
    "__CLASS__": "Adzuna::API::Response::Job",
    "id": "4321",
    "title": "<strong>Python</strong> Developer",
    "description": "Build APIs with Python &amp; SQL. <br/>Hybrid in Bengaluru.",
    "redirect_url": "https://www.adzuna.in/land/ad/4321",
    "created": "2026-12-18T09:30:00Z",
    "salary_min": 600000,
    "salary_max": 900000,
    "salary_is_predicted": "1",
    "contract_time": "full_time",
    "company": {"display_name": "Acme Labs"},
    "location": {"display_name": "Bengaluru, Karnataka", "area": ["India", "Karnataka"]},
    "category": {"label": "IT Jobs", "tag": "it-jobs"},
}


def settings(configured: bool = True) -> Settings:
    return Settings(
        supabase_url="https://example.supabase.co",
        supabase_publishable_key="sb_publishable_test",
        adzuna_app_id=APP_ID if configured else "",
        adzuna_app_key=SecretStr(APP_KEY if configured else ""),
    )


class FakeAdzuna:
    def __init__(self, status: int = 200, body: Any = None) -> None:
        self.status = status
        self.body = body if body is not None else {"count": 41, "results": [RESULT]}
        self.requests: list[httpx.Request] = []

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        return httpx.Response(self.status, json=self.body)

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handler))


# --- client ------------------------------------------------------------------


@pytest.mark.anyio
async def test_search_sends_only_search_terms_and_cleans_results() -> None:
    fake = FakeAdzuna()
    async with fake.client() as http:
        page = await market.search(
            http,
            settings(),
            market.MarketQuery(
                what="python",
                where="Bengaluru",
                page=2,
                contract="full_time",
                max_days_old=14,
                sort="date",
            ),
        )
    url = fake.requests[0].url
    assert url.path == "/v1/api/jobs/in/search/2"
    assert url.params["what"] == "python"
    assert url.params["where"] == "Bengaluru"
    assert url.params["full_time"] == "1"
    assert url.params["max_days_old"] == "14"
    assert url.params["sort_by"] == "date"
    assert url.params["app_id"] == APP_ID
    assert page.total == 41
    assert page.attribution_url == "https://www.adzuna.in"
    job = page.jobs[0]
    assert job.title == "Python Developer"
    assert job.description == "Build APIs with Python & SQL. Hybrid in Bengaluru."
    assert job.company == "Acme Labs"
    assert job.location == "Bengaluru, Karnataka"
    assert job.salary_min == 600000 and job.salary_is_estimate
    assert job.url.startswith("https://www.adzuna.in/")
    assert job.posted_at == "2026-12-18T09:30:00+00:00"


@pytest.mark.anyio
async def test_unusable_results_are_dropped_not_invented() -> None:
    body = {
        "results": [
            RESULT,
            {"title": "No link"},
            {"title": "Plain http", "redirect_url": "http://example.com/x"},
            "garbage",
            {**RESULT, "id": "2", "salary_min": "lots", "company": None, "created": "soon"},
        ]
    }
    async with FakeAdzuna(body=body).client() as http:
        page = await market.search(http, settings(), market.MarketQuery())
    assert [j.id for j in page.jobs] == ["4321", "2"]
    assert page.total == 2
    second = page.jobs[1]
    assert second.salary_min is None and second.company is None and second.posted_at is None


@pytest.mark.anyio
async def test_not_configured_makes_no_request() -> None:
    fake = FakeAdzuna()
    async with fake.client() as http:
        with pytest.raises(market.MarketUnavailable) as e:
            await market.search(http, settings(configured=False), market.MarketQuery())
    assert "ADZUNA_APP_ID" in e.value.message
    assert fake.requests == []


@pytest.mark.anyio
@pytest.mark.parametrize(
    ("status", "body", "expected_status", "words"),
    [
        (401, {"error": "auth"}, 503, "refused"),
        (429, {}, 429, "limit"),
        (500, {}, 502, "HTTP 500"),
        (200, {"unexpected": True}, 502, "couldn't read"),
    ],
)
async def test_adzuna_failures_are_explained(
    status: int, body: Any, expected_status: int, words: str
) -> None:
    async with FakeAdzuna(status, body).client() as http:
        with pytest.raises(market.MarketUnavailable) as e:
            await market.search(http, settings(), market.MarketQuery())
    assert e.value.status == expected_status
    assert words in e.value.message


@pytest.mark.anyio
async def test_unreachable_adzuna_is_explained() -> None:
    def fail(request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("down", request=request)

    async with httpx.AsyncClient(transport=httpx.MockTransport(fail)) as http:
        with pytest.raises(market.MarketUnavailable) as e:
            await market.search(http, settings(), market.MarketQuery())
    assert "couldn't be reached" in e.value.message


# --- endpoint ----------------------------------------------------------------


def token(sub: str) -> str:
    def part(data: dict[str, Any]) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")

    return f"{part({'alg': 'none'})}.{part({'sub': sub, 'aal': 'aal1'})}.sig"


def auth_handler(request: httpx.Request) -> httpx.Response:
    if request.url.path == "/auth/v1/user":
        bearer = request.headers["authorization"][7:]
        if bearer == "expired":
            return httpx.Response(401, json={"msg": "expired"})
        sub = json.loads(base64.urlsafe_b64decode(bearer.split(".")[1] + "=="))["sub"]
        return httpx.Response(200, json={"id": sub, "app_metadata": {}})
    return httpx.Response(404, json={})


@pytest.fixture
def make_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Callable[[FakeAdzuna, bool], httpx.AsyncClient]:
    def build(fake: FakeAdzuna, configured: bool = True) -> httpx.AsyncClient:
        monkeypatch.setattr("app.core.security.get_settings", lambda: settings(configured))
        monkeypatch.setattr("app.api.job_market.get_settings", lambda: settings(configured))
        app = create_app()

        async def db() -> AsyncIterator[Supabase]:
            async with httpx.AsyncClient(transport=httpx.MockTransport(auth_handler)) as http:
                yield Supabase(settings(configured), http)

        async def adzuna() -> AsyncIterator[httpx.AsyncClient]:
            async with fake.client() as http:
                yield http

        app.dependency_overrides[get_supabase] = db
        app.dependency_overrides[market_http] = adzuna
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    return build


@pytest.mark.anyio
async def test_endpoint_requires_sign_in(
    make_client: Callable[[FakeAdzuna, bool], httpx.AsyncClient],
) -> None:
    fake = FakeAdzuna()
    async with make_client(fake, True) as client:
        anonymous = await client.get("/api/v1/jobs/market?q=python")
        expired = await client.get(
            "/api/v1/jobs/market", headers={"Authorization": "Bearer expired"}
        )
    assert anonymous.status_code == 401
    assert expired.status_code == 401
    assert fake.requests == []


@pytest.mark.anyio
async def test_endpoint_returns_listings_and_never_leaks_keys(
    make_client: Callable[[FakeAdzuna, bool], httpx.AsyncClient],
) -> None:
    fake = FakeAdzuna()
    async with make_client(fake, True) as client:
        response = await client.get(
            "/api/v1/jobs/market?q=python&where=Mysuru&contract=permanent&days=7",
            headers={"Authorization": f"Bearer {token(STUDENT)}"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["provider"] == "adzuna" and body["total"] == 41
    assert body["jobs"][0]["title"] == "Python Developer"
    assert APP_KEY not in response.text and APP_ID not in response.text
    params = fake.requests[0].url.params
    assert params["where"] == "Mysuru" and params["permanent"] == "1"
    assert STUDENT not in str(fake.requests[0].url)


@pytest.mark.anyio
async def test_endpoint_explains_missing_keys(
    make_client: Callable[[FakeAdzuna, bool], httpx.AsyncClient],
) -> None:
    fake = FakeAdzuna()
    headers = {"Authorization": f"Bearer {token(STUDENT)}"}
    async with make_client(fake, False) as client:
        status = await client.get("/api/v1/jobs/market/status", headers=headers)
        search = await client.get("/api/v1/jobs/market", headers=headers)
    assert status.json()["configured"] is False
    assert search.status_code == 503
    assert "ADZUNA_APP_KEY" in search.json()["detail"]
    assert fake.requests == []


@pytest.mark.anyio
async def test_endpoint_rejects_bad_filters(
    make_client: Callable[[FakeAdzuna, bool], httpx.AsyncClient],
) -> None:
    fake = FakeAdzuna()
    headers = {"Authorization": f"Bearer {token(STUDENT)}"}
    async with make_client(fake, True) as client:
        bad_page = await client.get("/api/v1/jobs/market?page=999", headers=headers)
        bad_sort = await client.get("/api/v1/jobs/market?sort=random", headers=headers)
    assert bad_page.status_code == 422 and bad_sort.status_code == 422
    assert fake.requests == []
