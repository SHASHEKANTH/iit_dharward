"""Who is calling? Every protected endpoint depends on one of these functions.

The access token is validated by Supabase Auth (`/auth/v1/user`), which checks
its signature and expiry. Only after that do we read the `aal` claim from the
same token. The role comes from server-only `app_metadata`, never from data a
user can edit. The database checks role and status again through RLS.
"""

import base64
import binascii
import json
from dataclasses import dataclass
from typing import Annotated, Any

from fastapi import Depends, Header, HTTPException, status

from app.core.config import get_settings
from app.core.supabase import Supabase, SupabaseError, get_supabase


@dataclass(frozen=True)
class Principal:
    user_id: str
    role: str
    aal: str
    token: str


def _claims(token: str) -> dict[str, Any]:
    try:
        payload = token.split(".")[1]
        payload += "=" * (-len(payload) % 4)
        decoded = json.loads(base64.urlsafe_b64decode(payload))
    except (IndexError, ValueError, binascii.Error) as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Malformed access token") from exc
    if not isinstance(decoded, dict):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Malformed access token")
    return decoded


async def current_principal(
    supabase: Annotated[Supabase, Depends(get_supabase)],
    authorization: Annotated[str | None, Header()] = None,
) -> Principal:
    if not get_settings().supabase_ready:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The API isn't connected to Supabase. Add SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY "
            "and SUPABASE_SECRET_KEY to backend/.env.",
        )
    return await _authenticate(supabase, authorization)


async def signed_in(
    supabase: Annotated[Supabase, Depends(get_supabase)],
    authorization: Annotated[str | None, Header()] = None,
) -> Principal:
    """Any signed-in account. Needs only the publishable key, because
    endpoints using it never touch data with the secret key."""
    settings = get_settings()
    if not (settings.supabase_url and settings.supabase_publishable_key):
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE,
            "The API isn't connected to Supabase. Add SUPABASE_URL and "
            "SUPABASE_PUBLISHABLE_KEY to backend/.env.",
        )
    return await _authenticate(supabase, authorization)


async def _authenticate(supabase: Supabase, authorization: str | None) -> Principal:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Sign in first")
    token = authorization[7:].strip()
    try:
        user = await supabase.get_user(token)
    except SupabaseError as exc:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Your session has expired") from exc
    claims = _claims(token)
    if claims.get("sub") != user.get("id"):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token does not match its user")
    role = (user.get("app_metadata") or {}).get("role") or "student"
    return Principal(
        user_id=str(user["id"]), role=str(role), aal=str(claims.get("aal", "aal1")), token=token
    )


async def require_admin(
    principal: Annotated[Principal, Depends(current_principal)],
) -> Principal:
    if principal.role != "admin":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Administrator access only")
    if principal.aal != "aal2":
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Enter your authenticator code first")
    return principal


AdminPrincipal = Annotated[Principal, Depends(require_admin)]
SignedIn = Annotated[Principal, Depends(signed_in)]
