"""Administrator endpoints for accounts that need the Auth admin API.

Everything else administrators do (verifying companies, reading the audit log,
answering support) goes straight to the database under RLS.
"""

import re
import secrets
import string
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, field_validator

from app.core.config import get_settings
from app.core.security import AdminPrincipal
from app.core.supabase import Supabase, SupabaseError, get_supabase

router = APIRouter(prefix="/admin", tags=["admin"])
SupabaseDep = Annotated[Supabase, Depends(get_supabase)]

USERNAME = re.compile(r"^[a-z0-9][a-z0-9._-]{2,39}$")


def one_time_password(length: int = 16) -> str:
    """Random password with every character class, from the OS random source."""
    alphabet = string.ascii_letters + string.digits + "-_.!@#"
    while True:
        value = "".join(secrets.choice(alphabet) for _ in range(length))
        if (
            any(c.islower() for c in value)
            and any(c.isupper() for c in value)
            and any(c.isdigit() for c in value)
            and any(c in "-_.!@#" for c in value)
        ):
            return value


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
    one_time_password: str


class PasswordReset(BaseModel):
    one_time_password: str


class StatusChange(BaseModel):
    status: Literal["active", "suspended"]
    reason: str = Field(min_length=5, max_length=500)


def _fail(exc: SupabaseError, fallback: str) -> HTTPException:
    code = exc.status if exc.status in (400, 403, 404, 409, 422) else 502
    message = exc.message
    if "duplicate" in message.lower() or "already" in message.lower():
        code, message = 409, "That username is already taken"
    return HTTPException(code, message or fallback)


@router.post("/recruiters", status_code=status.HTTP_201_CREATED)
async def create_recruiter(
    body: NewRecruiter, admin: AdminPrincipal, supabase: SupabaseDep
) -> RecruiterCreated:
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
    if company[0]["status"] == "suspended":
        raise HTTPException(status.HTTP_409_CONFLICT, "This company is suspended")

    password = one_time_password()
    email = f"{body.username}@{get_settings().recruiter_email_domain}"
    try:
        user = await supabase.auth_admin_create_user(
            {
                "email": email,
                "password": password,
                "email_confirm": True,
                "app_metadata": {"role": "recruiter"},
                "user_metadata": {"display_name": body.full_name, "password_set": False},
            }
        )
    except SupabaseError as exc:
        raise _fail(exc, "Could not create the sign-in") from exc

    user_id = str(user["id"])
    try:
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

    return RecruiterCreated(user_id=user_id, username=body.username, one_time_password=password)


async def _recruiter_or_404(supabase: Supabase, admin: AdminPrincipal, user_id: UUID) -> None:
    rows = await supabase.rest_as(
        admin.token,
        "GET",
        "recruiter_accounts",
        params={"user_id": f"eq.{user_id}", "select": "user_id"},
    )
    if not rows:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Recruiter not found")


@router.post("/recruiters/{user_id}/reset-password")
async def reset_recruiter_password(
    user_id: UUID, admin: AdminPrincipal, supabase: SupabaseDep
) -> PasswordReset:
    try:
        await _recruiter_or_404(supabase, admin, user_id)
        password = one_time_password()
        await supabase.auth_admin_update_user(
            str(user_id), {"password": password, "user_metadata": {"password_set": False}}
        )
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
    return PasswordReset(one_time_password=password)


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
