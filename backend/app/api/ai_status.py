"""Reports whether AI analysis and OCR can run on this server.

Read-only and public: it reveals only the provider name, model name and a
reason, never keys, URLs with credentials or anything about users.
"""

import httpx
from fastapi import APIRouter
from pydantic import BaseModel

from app.ai.factory import code_provider
from app.analysis.extract import Ocr
from app.core.config import get_settings

router = APIRouter(tags=["ai"])


class AIStatus(BaseModel):
    provider: str
    model: str
    available: bool
    reason: str
    ocr_available: bool


@router.get("/ai/status")
async def ai_status() -> AIStatus:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=5) as http:
        status = await code_provider(settings, http).status()
    return AIStatus(
        provider=status.provider,
        model=status.model,
        available=status.available,
        reason="" if status.available else "AI analysis temporarily unavailable.",
        ocr_available=Ocr(settings.tesseract_cmd, settings.ocr_languages).available,
    )
