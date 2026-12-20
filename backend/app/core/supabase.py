"""Thin async client for the Supabase Auth and REST APIs.

Two kinds of call:
* `rest_as(token, ...)` runs as the signed-in person, so Row Level Security and
  the audit log see the real actor.
* `auth_admin_*` uses the secret key and exists only for what RLS cannot do:
  creating, updating and deleting Auth users.
* Service RPCs are restricted to worker jobs and the authenticated administrator's
  generated question write. Reads from the assessment API use the caller's token.
"""

from collections.abc import AsyncIterator
from typing import Any

import httpx

from app.core.config import Settings, get_settings


class SupabaseError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


def _message(response: httpx.Response) -> str:
    try:
        body = response.json()
    except ValueError:
        return response.text[:300] or f"HTTP {response.status_code}"
    if isinstance(body, dict):
        for key in ("msg", "message", "error_description", "error"):
            if isinstance(body.get(key), str):
                return str(body[key])
    return f"HTTP {response.status_code}"


class Supabase:
    def __init__(self, settings: Settings, http: httpx.AsyncClient) -> None:
        self.settings = settings
        self.http = http
        self.base = settings.supabase_url.rstrip("/")

    def _public_headers(self, token: str) -> dict[str, str]:
        return {
            "apikey": self.settings.supabase_publishable_key,
            "Authorization": f"Bearer {token}",
        }

    def _secret_headers(self) -> dict[str, str]:
        key = self.settings.supabase_secret_key.get_secret_value()
        return {"apikey": key, "Authorization": f"Bearer {key}"}

    async def _check(self, response: httpx.Response) -> Any:
        if response.status_code >= 400:
            raise SupabaseError(response.status_code, _message(response))
        if response.status_code == 204 or not response.content:
            return None
        return response.json()

    async def get_user(self, token: str) -> dict[str, Any]:
        """Asks Supabase Auth to validate the token and return its user."""
        response = await self.http.get(
            f"{self.base}/auth/v1/user", headers=self._public_headers(token)
        )
        result: dict[str, Any] = await self._check(response)
        return result

    async def rest_as(
        self,
        token: str,
        method: str,
        path: str,
        *,
        json: Any = None,
        params: dict[str, str] | None = None,
    ) -> Any:
        headers = self._public_headers(token) | {"Prefer": "return=representation"}
        response = await self.http.request(
            method, f"{self.base}/rest/v1/{path}", headers=headers, json=json, params=params
        )
        return await self._check(response)

    async def auth_admin_create_user(self, payload: dict[str, Any]) -> dict[str, Any]:
        response = await self.http.post(
            f"{self.base}/auth/v1/admin/users", headers=self._secret_headers(), json=payload
        )
        result: dict[str, Any] = await self._check(response)
        return result

    async def auth_admin_get_user(self, user_id: str) -> dict[str, Any]:
        response = await self.http.get(
            f"{self.base}/auth/v1/admin/users/{user_id}", headers=self._secret_headers()
        )
        result: dict[str, Any] = await self._check(response)
        return result

    async def auth_admin_recovery(self, email: str) -> dict[str, Any]:
        response = await self.http.post(
            f"{self.base}/auth/v1/admin/generate_link",
            headers=self._secret_headers(),
            json={"type": "recovery", "email": email},
        )
        result: dict[str, Any] = await self._check(response)
        return result

    async def auth_admin_update_user(self, user_id: str, payload: dict[str, Any]) -> None:
        response = await self.http.put(
            f"{self.base}/auth/v1/admin/users/{user_id}",
            headers=self._secret_headers(),
            json=payload,
        )
        await self._check(response)

    async def auth_admin_delete_user(self, user_id: str) -> None:
        response = await self.http.delete(
            f"{self.base}/auth/v1/admin/users/{user_id}", headers=self._secret_headers()
        )
        await self._check(response)

    # --- Privileged RPCs -------------------------------------------------------

    async def service_rpc(self, name: str, args: dict[str, Any]) -> Any:
        response = await self.http.post(
            f"{self.base}/rest/v1/rpc/{name}", headers=self._secret_headers(), json=args
        )
        return await self._check(response)

    async def service_select(self, table: str, params: dict[str, str]) -> list[dict[str, Any]]:
        response = await self.http.get(
            f"{self.base}/rest/v1/{table}", headers=self._secret_headers(), params=params
        )
        result: list[dict[str, Any]] = await self._check(response)
        return result

    async def service_download(self, bucket: str, key: str, max_bytes: int) -> bytes:
        url = f"{self.base}/storage/v1/object/{bucket}/{key}"
        async with self.http.stream("GET", url, headers=self._secret_headers()) as response:
            if response.status_code >= 400:
                await response.aread()
                raise SupabaseError(response.status_code, _message(response))
            data = bytearray()
            async for part in response.aiter_bytes():
                data.extend(part)
                if len(data) > max_bytes:
                    raise SupabaseError(413, "File is larger than allowed")
            return bytes(data)


async def get_supabase() -> AsyncIterator[Supabase]:
    async with httpx.AsyncClient(timeout=15) as http:
        yield Supabase(get_settings(), http)
