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


RECRUITER_ID = "00000000-0000-0000-0000-0000000000b1"
EMAIL = "priya.hr@recruiters.hiskill.invalid"


class FakeSupabase:
    duplicate = False
    recovery_role = "recruiter"
    recovery_id = RECRUITER_ID
    account_status = "active"
    creation_role = "recruiter"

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
            if self.duplicate:
                return httpx.Response(422, json={"msg": "Email already exists"})
            return httpx.Response(
                200,
                json={
                    "id": RECRUITER_ID,
                    "email": EMAIL,
                    "app_metadata": {"role": self.creation_role},
                    "email_confirmed_at": "2026-12-20T01:00:00Z",
                },
            )
        if path == "/auth/v1/admin/generate_link":
            assert body == {"type": "recovery", "email": EMAIL}
            assert key == SECRET
            return httpx.Response(
                200,
                json={
                    "id": self.recovery_id,
                    "email": EMAIL,
                    "app_metadata": {"role": self.recovery_role},
                    "verification_type": "recovery",
                    "email_confirmed_at": "2026-12-20T01:00:00Z",
                    "email_otp": "mock-code",
                },
            )
        if path == "/rest/v1/recruiter_profiles":
            if self.fail_profile_insert:
                return httpx.Response(400, json={"message": "violates check constraint"})
            return httpx.Response(201, json=[body])
        if path == "/rest/v1/recruiter_accounts":
            if request.method == "GET":
                return httpx.Response(
                    200,
                    json=[
                        {
                            "username": "priya.hr",
                            "users": {"status": self.account_status, "role": "recruiter"},
                        }
                    ],
                )
            return httpx.Response(201, json=[body])
        if path == f"/auth/v1/admin/users/{RECRUITER_ID}" and request.method == "GET":
            return httpx.Response(
                200,
                json={
                    "id": RECRUITER_ID,
                    "email": EMAIL,
                    "app_metadata": {"role": self.creation_role},
                    "email_confirmed_at": "2026-12-20T01:00:00Z",
                },
            )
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
async def test_creates_recruiter_and_returns_only_setup_code(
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
    assert data == {"user_id": RECRUITER_ID, "username": "priya.hr", "setup_code": "mock-code"}
    assert response.headers["cache-control"] == "no-store"

    create = next(c for c in fake.calls if c[1] == "/auth/v1/admin/users")
    assert create[3] == SECRET  # only the Auth admin call uses the secret key
    assert create[2] is not None
    assert create[2]["email"] == "priya.hr@recruiters.hiskill.invalid"
    assert create[2]["email_confirm"] is True
    assert create[2]["password"] not in response.text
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


@pytest.mark.anyio
@pytest.mark.parametrize(
    "case,expected",
    [
        ("duplicate", 409),
        ("wrong_role", 502),
        ("recruiter_as_admin", 403),
    ],
)
async def test_rejects_invalid_creation(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient], case: str, expected: int
) -> None:
    fake = FakeSupabase(role="recruiter" if case == "recruiter_as_admin" else "admin")
    fake.duplicate = case == "duplicate"
    if case == "wrong_role":
        fake.creation_role = "student"
    async with make_client(fake) as client:
        response = await client.post(
            "/api/v1/admin/recruiters",
            json=NEW,
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert response.status_code == expected
    assert not any(path.endswith("generate_link") for _, path, _, _ in fake.calls)
    if case != "wrong_role":
        assert not any(method == "DELETE" for method, *_ in fake.calls)


@pytest.mark.anyio
@pytest.mark.parametrize(
    "case", ["success", "suspended", "other_id", "other_role", "wrong_account"]
)
async def test_recruiter_reset(
    make_client: Callable[[FakeSupabase], httpx.AsyncClient], case: str
) -> None:
    fake = FakeSupabase()
    if case == "suspended":
        fake.account_status = "suspended"
    if case == "wrong_account":
        fake.creation_role = "student"
    if case == "other_id":
        fake.recovery_id = ADMIN_ID
    if case == "other_role":
        fake.recovery_role = "admin"
    async with make_client(fake) as client:
        response = await client.post(
            f"/api/v1/admin/recruiters/{RECRUITER_ID}/reset-password",
            headers={"Authorization": f"Bearer {token(ADMIN_ID)}"},
        )
    assert not any(method == "PUT" for method, *_ in fake.calls)
    if case in ("wrong_account", "suspended"):
        assert not any(path.endswith("generate_link") for _, path, _, _ in fake.calls)
    if case == "success":
        assert response.status_code == 200
        assert response.json() == {"setup_code": "mock-code"}
        assert response.headers["cache-control"] == "no-store"
        assert any(path.endswith("/admin_log") for _, path, _, _ in fake.calls)
    else:
        assert response.status_code == 409
        assert "mock-code" not in response.text
