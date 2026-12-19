"""Admin account endpoints, with Supabase replaced by an in-memory fake.

The fake records every outgoing call so the tests can check what was sent,
with which key, and that half-created accounts are rolled back.
"""

import base64
import json
from collections.abc import AsyncIterator, Callable
from typing import Any

import httpx
import pytest
from pydantic import SecretStr

from app.api.admin_accounts import one_time_password
from app.core.config import Settings, get_settings
from app.core.supabase import Supabase, get_supabase
from app.main import create_app

PUBLISHABLE = "sb_publishable_test"
SECRET = "sb_secret_test"  # noqa: S105 - fake value for the mock transport
ADMIN_ID = "00000000-0000-0000-0000-0000000000a1"
COMPANY_ID = "00000000-0000-0000-0000-0000000000c1"


def token(sub: str, aal: str = "aal2") -> str:
    def part(data: dict[str, Any]) -> str:
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")

    return f"{part({'alg': 'none'})}.{part({'sub': sub, 'aal': aal})}.sig"


class FakeSupabase:
    def __init__(self, role: str = "admin", company_status: str = "verified") -> None:
        self.role = role
        self.company_status = company_status
        self.calls: list[tuple[str, str, dict[str, Any] | None, str]] = []
        self.fail_profile_insert = False

    def handler(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content) if request.content else None
        key = request.headers.get("apikey", "")
        self.calls.append((request.method, request.url.path, body, key))
        path = request.url.path
        if path == "/auth/v1/user":
            bearer = request.headers["authorization"][7:]
            sub = json.loads(base64.urlsafe_b64decode(bearer.split(".")[1] + "=="))["sub"]
            return httpx.Response(200, json={"id": sub, "app_metadata": {"role": self.role}})
        if path == "/rest/v1/companies":
            return httpx.Response(200, json=[{"id": COMPANY_ID, "status": self.company_status}])
        if path == "/auth/v1/admin/users" and request.method == "POST":
            return httpx.Response(200, json={"id": "00000000-0000-0000-0000-0000000000b1"})
        if path == "/rest/v1/recruiter_profiles":
            if self.fail_profile_insert:
                return httpx.Response(400, json={"message": "violates check constraint"})
            return httpx.Response(201, json=[body])
        if path == "/rest/v1/recruiter_accounts":
            if request.method == "GET":
                return httpx.Response(200, json=[{"user_id": "x"}])
            return httpx.Response(201, json=[body])
        if path.startswith("/auth/v1/admin/users/"):
            return httpx.Response(200, json={})
        if path.startswith("/rest/v1/rpc/"):
            return httpx.Response(200, json=None)
        return httpx.Response(404, json={"message": "unexpected " + path})


def settings() -> Settings:
    return Settings(
        supabase_url="https://example.supabase.co",
        supabase_publishable_key=PUBLISHABLE,
        supabase_secret_key=SecretStr(SECRET),
    )


@pytest.fixture
def anyio_backend() -> str:
    return "asyncio"


@pytest.fixture
def make_client(
    monkeypatch: pytest.MonkeyPatch,
) -> Callable[[FakeSupabase], httpx.AsyncClient]:
    monkeypatch.setattr("app.core.security.get_settings", settings)
    monkeypatch.setattr("app.api.admin_accounts.get_settings", settings)

    def build(fake: FakeSupabase) -> httpx.AsyncClient:
        app = create_app()

        async def override() -> AsyncIterator[Supabase]:
            async with httpx.AsyncClient(transport=httpx.MockTransport(fake.handler)) as http:
                yield Supabase(settings(), http)

        app.dependency_overrides[get_supabase] = override
        app.dependency_overrides[get_settings] = settings
        return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")

    return build


NEW = {"username": "Priya.HR", "full_name": "Priya Rao", "company_id": COMPANY_ID}


@pytest.mark.anyio
async def test_requires_a_token(make_client: Callable[[FakeSupabase], httpx.AsyncClient]) -> None:
    async with make_client(FakeSupabase()) as client:
        response = await client.post("/api/v1/admin/recruiters", json=NEW)
    assert response.status_code == 401


@pytest.mark.anyio
async def test_students_are_refused(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    fake = FakeSupabase(role="student")
    async with make_client(fake) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW,
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 403
    assert not any(path == "/auth/v1/admin/users" for _, path, _, _ in fake.calls)


@pytest.mark.anyio
async def test_admin_without_authenticator_code_is_refused(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    async with make_client(FakeSupabase()) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW,
            headers={"Authorization": f"Bearer {token(ADMIN_ID, aal='aal1')}"},
        )
    assert response.status_code == 403
    assert "authenticator" in response.json()["detail"]


@pytest.mark.anyio
async def test_creates_recruiter_and_returns_one_time_password(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    fake = FakeSupabase()
    async with make_client(fake) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW,
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["username"] == "priya.hr"
    assert len(data["one_time_password"]) == 16

    create = next(c for c in fake.calls if c[1] == "/auth/v1/admin/users")
    assert create[3] == SECRET  # only the Auth admin call uses the secret key
    assert create[2] is not None
    assert create[2]["email"] == "priya.hr@recruiters.hiskill.invalid"
    assert create[2]["app_metadata"] == {"role": "recruiter"}
    rest_keys = {c[3] for c in fake.calls if c[1].startswith("/rest/v1/")}
    assert rest_keys == {PUBLISHABLE}  # table writes run as the admin, under RLS


@pytest.mark.anyio
async def test_failed_profile_insert_deletes_the_auth_user(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    fake = FakeSupabase()
    fake.fail_profile_insert = True
    async with make_client(fake) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW,
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 400
    assert any(m == "DELETE" and p.startswith("/auth/v1/admin/users/") for m, p, _, _ in fake.calls)


@pytest.mark.anyio
async def test_suspended_company_is_refused(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    async with make_client(FakeSupabase(company_status="suspended")) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW,
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 409


@pytest.mark.anyio
async def test_bad_username_is_rejected(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    async with make_client(FakeSupabase()) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW | {"username": "no spaces!"},
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 422


@pytest.mark.anyio
async def test_suspend_bans_sign_in_and_logs(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    fake = FakeSupabase()
    target = "00000000-0000-0000-0000-0000000000b1"
    async with make_client(fake) as client:
        response = await client.post(
            f"/api/v1/admin/users/{target}/status",
            json={"status": "suspended", "reason": "Company asked us to"},
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 204
    paths = [p for _, p, _, _ in fake.calls]
    assert "/rest/v1/rpc/admin_set_user_status" in paths
    ban = next(c for c in fake.calls if c[1] == f"/auth/v1/admin/users/{target}")
    assert ban[2] == {"ban_duration": "876000h"}


@pytest.mark.anyio
async def test_cannot_suspend_yourself(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient],
) -> None:
    async with make_client(FakeSupabase()) as client:
        response = await client.post(
            f"/api/v1/admin/users/{ADMIN_ID}/status",
            json={"status": "suspended", "reason": "testing self"},
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == 400


def test_one_time_passwords_are_strong_and_unique() -> None:
    values = {one_time_password() for _ in range(200)}
    assert len(values) == 200
    for value in values:
        assert len(value) == 16
        assert any(c.isupper() for c in value) and any(c.isdigit() for c in value)
