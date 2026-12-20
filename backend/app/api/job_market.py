"""Job market: live vacancies from the licensed Adzuna API (see app.jobs.market).

Signed-in accounts only, so the shared Adzuna request allowance isn't spent by
anonymous traffic. Listings are passed through, never stored.
"""

from collections.abc import AsyncIterator
from typing import Annotated, Literal

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel

from app.core.config import get_settings
from app.core.security import SignedIn
from app.jobs import market

router = APIRouter(prefix="/jobs/market", tags=["jobs"])


async def market_http() -> AsyncIterator[httpx.AsyncClient]:
    async with httpx.AsyncClient(timeout=15) as http:
        yield http


MarketHttp = Annotated[httpx.AsyncClient, Depends(market_http)]


class MarketStatus(BaseModel):
    provider: Literal["adzuna"] = "adzuna"
    configured: bool
    country: str
    message: str | None


class MarketJob(BaseModel):
    id: str
    title: str
    company: str | None
    location: str | None
    description: str
    url: str
    posted_at: str | None
    salary_min: float | None
    salary_max: float | None
    salary_is_estimate: bool
    contract_type: str | None
    contract_time: str | None
    category: str | None


class MarketResults(BaseModel):
    provider: Literal["adzuna"] = "adzuna"
    attribution_url: str
    total: int
    page: int
    page_size: int
    jobs: list[MarketJob]


@router.get("/status")
async def market_status(_: SignedIn) -> MarketStatus:
    settings = get_settings()
    ready = market.configured(settings)
    return MarketStatus(
        configured=ready,
        country=settings.adzuna_country,
        message=None if ready else market.NOT_CONFIGURED,
    )


@router.get("")
async def search_market(
    _: SignedIn,
    http: MarketHttp,
    q: Annotated[str, Query(max_length=100)] = "",
    where: Annotated[str, Query(max_length=100)] = "",
    page: Annotated[int, Query(ge=1, le=market.MAX_PAGE)] = 1,
    contract: market.Contract = "",
    days: Annotated[int | None, Query(ge=1, le=60)] = None,
    sort: market.Sort = "relevance",
) -> MarketResults:
    query = market.MarketQuery(
        what=q, where=where, page=page, contract=contract, max_days_old=days, sort=sort
    )
    try:
        result = await market.search(http, get_settings(), query)
    except market.MarketUnavailable as e:
        raise HTTPException(e.status, e.message) from e
    return MarketResults(
        attribution_url=result.attribution_url,
        total=result.total,
        page=result.page,
        page_size=result.page_size,
        jobs=[MarketJob(**vars(j)) for j in result.jobs],
    )
