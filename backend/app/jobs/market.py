"""Job market: live vacancies from the Adzuna jobs API.

Adzuna is a licensed job search API (https://developer.adzuna.com). HI Skill
never scrapes job sites. Listings are fetched on request, shown with Adzuna's
attribution and linked to Adzuna's own advert page; nothing is stored, because
the Adzuna terms ask that all queries go through Adzuna.

The keys stay on the server. Only the search words, place and filters are sent
to Adzuna, never anything about the student.
"""

import html
import re
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal

import httpx

from app.core.config import Settings

API_ROOT = "https://api.adzuna.com/v1/api/jobs"
PAGE_SIZE = 20
MAX_PAGE = 50
# Adzuna's site for each supported country; the attribution must link to it.
LOCAL_SITES = {
    "in": "https://www.adzuna.in",
    "gb": "https://www.adzuna.co.uk",
    "us": "https://www.adzuna.com",
}

Contract = Literal["", "full_time", "part_time", "contract", "permanent"]
Sort = Literal["relevance", "date", "salary"]


class MarketUnavailable(Exception):
    """The job market can't be searched; the message says why and what to do."""

    def __init__(self, message: str, status: int = 503) -> None:
        super().__init__(message)
        self.message = message
        self.status = status


@dataclass(frozen=True)
class MarketQuery:
    what: str = ""
    where: str = ""
    page: int = 1
    contract: Contract = ""
    max_days_old: int | None = None
    sort: Sort = "relevance"


@dataclass(frozen=True)
class MarketJob:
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


@dataclass(frozen=True)
class MarketPage:
    total: int
    page: int
    page_size: int
    jobs: list[MarketJob] = field(default_factory=list)
    attribution_url: str = LOCAL_SITES["in"]


def configured(settings: Settings) -> bool:
    return bool(settings.adzuna_app_id and settings.adzuna_app_key.get_secret_value())


NOT_CONFIGURED = (
    "The job market isn't connected yet. Get a free API ID and key at "
    "https://developer.adzuna.com, then add ADZUNA_APP_ID and ADZUNA_APP_KEY to "
    "backend/.env and restart the API."
)


def _clean(text: Any, limit: int) -> str:
    if not isinstance(text, str):
        return ""
    plain = re.sub(r"<[^>]+>", " ", html.unescape(text))
    plain = re.sub(r"\s+", " ", plain).strip()
    return plain if len(plain) <= limit else plain[: limit - 1].rstrip() + "…"


def _number(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value) if value > 0 else None


def _name(value: Any) -> str | None:
    if isinstance(value, dict) and isinstance(value.get("display_name"), str):
        return _clean(value["display_name"], 120) or None
    return None


def _date(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        return datetime.fromisoformat(value.replace("Z", "+00:00")).isoformat()
    except ValueError:
        return None


def _job(raw: Any) -> MarketJob | None:
    """Turns one Adzuna result into a listing, or None if it lacks a title or link."""
    if not isinstance(raw, dict):
        return None
    title = _clean(raw.get("title"), 200)
    url = raw.get("redirect_url")
    if not title or not isinstance(url, str) or not url.startswith("https://"):
        return None
    category = raw.get("category")
    label = category.get("label") if isinstance(category, dict) else None
    return MarketJob(
        id=str(raw.get("id") or url),
        title=title,
        company=_name(raw.get("company")),
        location=_name(raw.get("location")),
        description=_clean(raw.get("description"), 600),
        url=url,
        posted_at=_date(raw.get("created")),
        salary_min=_number(raw.get("salary_min")),
        salary_max=_number(raw.get("salary_max")),
        salary_is_estimate=str(raw.get("salary_is_predicted")) == "1",
        contract_type=raw.get("contract_type")
        if isinstance(raw.get("contract_type"), str)
        else None,
        contract_time=raw.get("contract_time")
        if isinstance(raw.get("contract_time"), str)
        else None,
        category=_clean(label, 80) or None,
    )


def _params(settings: Settings, q: MarketQuery) -> dict[str, str]:
    params = {
        "app_id": settings.adzuna_app_id,
        "app_key": settings.adzuna_app_key.get_secret_value(),
        "results_per_page": str(PAGE_SIZE),
        "content-type": "application/json",
        "sort_by": q.sort,
    }
    if q.what.strip():
        params["what"] = q.what.strip()[:100]
    if q.where.strip():
        params["where"] = q.where.strip()[:100]
    if q.contract:
        params[q.contract] = "1"
    if q.max_days_old:
        params["max_days_old"] = str(q.max_days_old)
    return params


async def search(http: httpx.AsyncClient, settings: Settings, q: MarketQuery) -> MarketPage:
    if not configured(settings):
        raise MarketUnavailable(NOT_CONFIGURED)
    country = settings.adzuna_country
    page = min(max(q.page, 1), MAX_PAGE)
    try:
        response = await http.get(
            f"{API_ROOT}/{country}/search/{page}",
            params=_params(settings, q),
            headers={"Accept": "application/json"},
        )
    except httpx.HTTPError as e:
        raise MarketUnavailable("Adzuna couldn't be reached. Try again in a minute.") from e
    if response.status_code in (401, 403):
        raise MarketUnavailable(
            "Adzuna refused the API ID or key in backend/.env. Check ADZUNA_APP_ID and "
            "ADZUNA_APP_KEY at https://developer.adzuna.com."
        )
    if response.status_code == 429:
        raise MarketUnavailable(
            "The job market has reached Adzuna's request limit for now. Try again later.", 429
        )
    if response.status_code >= 400:
        raise MarketUnavailable(f"Adzuna returned an error (HTTP {response.status_code}).", 502)
    try:
        body = response.json()
    except ValueError as e:
        raise MarketUnavailable("Adzuna sent a reply HI Skill couldn't read.", 502) from e
    if not isinstance(body, dict) or not isinstance(body.get("results"), list):
        raise MarketUnavailable("Adzuna sent a reply HI Skill couldn't read.", 502)
    jobs = [job for raw in body["results"] if (job := _job(raw))]
    count = body.get("count")
    total = count if isinstance(count, int) and count >= 0 else len(jobs)
    return MarketPage(
        total=total,
        page=page,
        page_size=PAGE_SIZE,
        jobs=jobs,
        attribution_url=LOCAL_SITES.get(country, LOCAL_SITES["gb"]),
    )
