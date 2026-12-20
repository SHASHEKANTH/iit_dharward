"""Administrator endpoints for accounts that need the Auth admin API.

Everything else administrators do (verifying companies, reading the audit log,
answering support) goes straight to the database under RLS.
"""

import logging
import re
import secrets
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, Field, field_validator

from app.core.config import get_settings
from app.core.security import AdminPrincipal
from app.core.supabase import Supabase, SupabaseError, get_supabase

router = APIRouter(prefix="/admin", tags=["admin"])
SupabaseDep = Annotated[Supabase, Depends(get_supabase)]

USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{2,39}$")


logger = logging.getLogger(__name__)


def recruiter_email(username: str) -> str:
    return f"{username.strip().lower()}@{get_settings().recruiter_email_domain.strip().lower()}"


def _matches_recruiter(user: dict[str, Any], user_id: str, email: str) -> bool:
    return (
        user.get("id") == user_id
        and user.get("email") == email
        and (user.get("app_metadata") or {}).get("role") == "recruiter"
        and bool(user.get("email_confirmed_at"))
    )


async def _setup_code(supabase: Supabase, user_id: str, email: str) -> str:
    # Only release a recovery credential for this exact recruiter identity.
    try:
        link = await supabase.auth_admin_recovery(email)
    except SupabaseError as exc:
        logger.warning("recruiter recovery failed status=%s", exc.status)
        raise HTTPException(502, "Account exists. Retry reset from Recruiter accounts.") from None
    if (
        not _matches_recruiter(link, user_id, email)
        or link.get("verification_type") != "recovery"
        or not link.get("email_otp")
    ):
        logger.warning("recruiter recovery identity check failed")
        raise HTTPException(409, "Recruiter identity could not be verified. Contact support.")
    return str(link["email_otp"])


class NewRecruiter(BaseModel):
    username: str = Field(min_length=3, max_length=40)
    full_name: str = Field(min_length=1, max_length=120)
    job_title: str | None = Field(default=None, max_length=120)
    company_id: UUID

    @field_validator("username")
    @classmethod
    def check_username(cls, value: str) -> str:
        value = value.strip().lower()
        if not USERNAME.match(value):
            raise ValueError("Use 3-40 lowercase letters, numbers, dots, dashes or underscores")
        return value

    @field_validator("full_name", "job_title")
    @classmethod
    def strip(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class RecruiterCreated(BaseModel):
    user_id: str
    username: str
    setup_code: str


class PasswordReset(BaseModel):
    setup_code: str


class StatusChange(BaseModel):
    status: Literal["active", "suspended"]
    reason: str = Field(min_length=5, max_length=500)


def _fail(exc: SupabaseError, fallback: str) -> HTTPException:
    code = exc.status if exc.status in (400, 403, 404, 409, 422) else 502
    logger.warning("admin account operation failed status=%s", exc.status)
    message = exc.message
    if "duplicate" in message.lower() or "already" in message.lower():
        return HTTPException(409, "That username is already taken")
    return HTTPException(code, fallback)


@router.post("/recruiters", status_code=status.HTTP_201_CREATED)
async def create_recruiter(
    body: NewRecruiter, response: Response, admin: AdminPrincipal, supabase: SupabaseDep
) -> RecruiterCreated:
    response.headers["Cache-Control"] = "no-store"
    # The company must exist and be visible to this administrator.
    try:
        company = await supabase.rest_as(
            admin.token,
            "GET",
            "companies",
            params={"id": f"eq.{body.company_id}", "select": "id,status"},
        )
    except SupabaseError as exc:
        raise _fail(exc, "Could not read the company") from exc
    if not company:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Company not found")
    if company[0]["status"] != "verified":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Recruiter accounts can only be created for verified companies",
        )

    email = recruiter_email(body.username)
    try:
        user = await supabase.auth_admin_create_user(
            {
                "email": email,
                "password": secrets.token_urlsafe(32) + "aA1!",
                "email_confirm": True,
                "app_metadata": {"role": "recruiter"},
                "user_metadata": {"display_name": body.full_name},
            }
        )
    except SupabaseError as exc:
        raise _fail(exc, "Could not create the sign-in") from exc

    user_id = str(user["id"])
    try:
        if not _matches_recruiter(user, user_id, email):
            logger.warning("recruiter creation identity check failed")
            raise SupabaseError(502, "Invalid Auth identity")
        # Written as the administrator so the audit log records who did it.
        await supabase.rest_as(
            admin.token,
            "POST",
            "recruiter_profiles",
            json={
                "user_id": user_id,
                "company_id": str(body.company_id),
                "full_name": body.full_name,
                "job_title": body.job_title,
            },
        )
        await supabase.rest_as(
            admin.token,
            "POST",
            "recruiter_accounts",
            json={"user_id": user_id, "username": body.username, "created_by": admin.user_id},
        )
    except SupabaseError as exc:
        # Undo the Auth user so no half-created account is left behind.
        await supabase.auth_admin_delete_user(user_id)
        raise _fail(exc, "Could not save the recruiter") from exc

    code = await _setup_code(supabase, user_id, email)
    return RecruiterCreated(user_id=user_id, username=body.username, setup_code=code)


@router.post("/recruiters/{user_id}/reset-password")
async def reset_recruiter_password(
    user_id: UUID, response: Response, admin: AdminPrincipal, supabase: SupabaseDep
) -> PasswordReset:
    response.headers["Cache-Control"] = "no-store"
    try:
        rows = await supabase.rest_as(
            admin.token,
            "GET",
            "recruiter_accounts",
            params={
                "user_id": f"eq.{user_id}",
                "select": "username,users!recruiter_accounts_user_id_fkey(status,role)",
            },
        )
        if not rows:
            raise HTTPException(404, "Recruiter not found")
        if rows[0]["users"] != {"status": "active", "role": "recruiter"}:
            raise HTTPException(409, "An active recruiter account is required")
        email = recruiter_email(rows[0]["username"])
        user = await supabase.auth_admin_get_user(str(user_id))
        if not _matches_recruiter(user, str(user_id), email):
            logger.warning("recruiter reset identity check failed")
            raise HTTPException(409, "Recruiter identity could not be verified. Contact support.")
        code = await _setup_code(supabase, str(user_id), email)
        await supabase.rest_as(
            admin.token,
            "POST",
            "rpc/admin_log",
            json={
                "p_action": "admin.recruiter.password_reset",
                "p_subject_type": "users",
                "p_subject_id": str(user_id),
            },
        )
    except SupabaseError as exc:
        raise _fail(exc, "Could not reset the password") from exc
    return PasswordReset(setup_code=code)


@router.post("/users/{user_id}/status", status_code=status.HTTP_204_NO_CONTENT)
async def change_user_status(
    user_id: UUID, body: StatusChange, admin: AdminPrincipal, supabase: SupabaseDep
) -> None:
    if str(user_id) == admin.user_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "You can't suspend your own account")
    try:
        # Database first: this checks admin rights and writes the audit entry.
        await supabase.rest_as(
            admin.token,
            "POST",
            "rpc/admin_set_user_status",
            json={"p_user": str(user_id), "p_status": body.status, "p_reason": body.reason},
        )
        # Then stop or restore sign-in itself, so a suspended person can't refresh tokens.
        await supabase.auth_admin_update_user(
            str(user_id), {"ban_duration": "876000h" if body.status == "suspended" else "none"}
        )
    except SupabaseError as exc:
        raise _fail(exc, "Could not change the account status") from exc
