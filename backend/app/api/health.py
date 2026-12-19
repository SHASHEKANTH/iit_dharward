"""Liveness endpoint. Reports only that the API process is running.

Dependency checks (database, storage, Ollama, runner) belong to the admin
health screen and are added when those services exist.
"""

from typing import Literal

from fastapi import APIRouter
from pydantic import BaseModel

from app import __version__

router = APIRouter(tags=["health"])


class Health(BaseModel):
    status: Literal["ok"]
    version: str


@router.get("/health")
def health() -> Health:
    return Health(status="ok", version=__version__)
