"""Source intake, administration and private assessment reports."""

import asyncio
import hashlib
from typing import Annotated, Any, Literal
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field

from app.ai.factory import code_provider
from app.ai.provider import InvalidOutput, ProviderUnavailable
from app.analysis.assessment import analyze, draft_exam
from app.analysis.extract import Ocr, ext_of, extract_bytes
from app.analysis.report import render_pdf
from app.core.config import get_settings
from app.core.security import AdminPrincipal, Principal, current_principal
from app.core.supabase import Supabase, SupabaseError, get_supabase


def private_response(response: Response) -> None:
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(
    prefix="/assessments", tags=["assessments"], dependencies=[Depends(private_response)]
)
Database = Annotated[Supabase, Depends(get_supabase)]
Caller = Annotated[Principal, Depends(current_principal)]
AI_DOWN = "AI analysis temporarily unavailable."
generation_slot = asyncio.Semaphore(1)


async def read(db: Supabase, actor: Principal, resource: str, **params: str) -> Any:
    try:
        return await db.rest_as(actor.token, "GET", resource, params=params)
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not retrieve assessment records.") from exc


def passages_for(filename: str, data: bytes) -> list[dict[str, str]]:
    settings = get_settings()
    try:
        result = extract_bytes(filename, data, Ocr(settings.tesseract_cmd, settings.ocr_languages))
    except Exception as exc:
        raise HTTPException(422, "The document could not be read.") from exc
    passages = []
    for chunk in result.chunks:
        text = " ".join(chunk.content.replace("\x00", "").split())
        for offset in range(0, len(text), 1800):
            passages.append(
                {
                    "location": f"{chunk.location}, character {offset + 1}",
                    "text": text[offset : offset + 1800],
                }
            )
    if not passages or len(passages) > 300 or result.skipped:
        raise HTTPException(422, "Upload a smaller, fully readable text document or PDF.")
    return passages


@router.post("/materials", status_code=201)
async def upload(
    request: Request,
    filename: Annotated[str, Query(min_length=1, max_length=160)],
    kind: Literal["notes", "paper"],
    admin: AdminPrincipal,
    db: Database,
) -> dict[str, Any]:
    if ext_of(filename) not in {"pdf", "txt", "md"} or "/" in filename or "\\" in filename:
        raise HTTPException(422, "Use a PDF, TXT or Markdown file.")
    data = bytearray()
    async for chunk in request.stream():
        if len(data) + len(chunk) > 5 * 1024 * 1024:
            raise HTTPException(413, "Maximum upload size is 5 MiB.")
        data.extend(chunk)
    passages = await run_in_threadpool(passages_for, filename, bytes(data))
    try:
        rows = await db.rest_as(
            admin.token,
            "POST",
            "assessment_materials",
            params={"select": "id,filename"},
            json={
                "filename": filename,
                "kind": kind,
                "uploaded_by": admin.user_id,
                "checksum": hashlib.sha256(data).hexdigest(),
                "passages": passages,
            },
        )
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not store material.") from exc
    return dict(rows[0])


@router.get("/admin")
async def admin_data(
    admin: AdminPrincipal, db: Database, offset: int = Query(0, ge=0)
) -> dict[str, Any]:
    students, materials, drafts = await asyncio.gather(
        read(
            db,
            admin,
            "users",
            select="id,display_name,status,created_at",
            role="eq.student",
            data_origin="eq.live",
            order="created_at.desc,id",
            limit="51",
            offset=str(offset),
        ),
        read(
            db,
            admin,
            "assessment_materials",
            select="id,filename,kind,created_at,checksum",
            order="created_at.desc",
            limit="25",
        ),
        read(
            db,
            admin,
            "assessments",
            select="id,title,duration_minutes,assessment_items(questions!inner(prompt,options,topic,source_ref,material_id,question_keys(answer,explanation)))",
            status="eq.draft",
            order="created_at.desc",
            limit="25",
        ),
    )
    return {
        "students": students[:50],
        "more": len(students) > 50,
        "materials": materials,
        "drafts": [
            row
            for row in drafts
            if row["assessment_items"]
            and all(i["questions"]["material_id"] for i in row["assessment_items"])
        ],
    }


@router.get("/materials/{material_id}")
async def material_text(material_id: UUID, admin: AdminPrincipal, db: Database) -> Any:
    rows = await read(db, admin, "assessment_materials", id=f"eq.{material_id}", select="passages")
    if not rows:
        raise HTTPException(404, "Material unavailable.")
    return rows[0]["passages"]


class Generation(BaseModel):
    material_id: UUID
    skill_id: UUID
    domain: Literal["Technical", "Aptitude", "Reasoning"]
    title: str = Field(min_length=3, max_length=120)
    start: int = Field(ge=0, lt=300)
    minutes: int = Field(ge=5, le=300)
    count: int = Field(ge=4, le=12)


@router.post("/generate", status_code=201)
async def generate_exam(body: Generation, admin: AdminPrincipal, db: Database) -> dict[str, Any]:
    materials, skills = await asyncio.gather(
        read(db, admin, "assessment_materials", id=f"eq.{body.material_id}", select="passages"),
        read(db, admin, "skills", id=f"eq.{body.skill_id}", select="name", status="eq.active"),
    )
    if not materials or not skills or body.start >= len(materials[0]["passages"]):
        raise HTTPException(404, "Material, passage or skill unavailable.")
    if generation_slot.locked():
        raise HTTPException(429, "Another assessment is being generated. Try again shortly.")
    settings = get_settings()
    try:
        async with (
            generation_slot,
            httpx.AsyncClient(timeout=settings.ollama_timeout_seconds) as http,
        ):
            items, model = await draft_exam(
                code_provider(settings, http),
                materials[0]["passages"],
                skills[0]["name"],
                body.domain,
                body.count,
                body.start,
            )
    except InvalidOutput as exc:
        raise HTTPException(422, "No valid source-grounded draft. Try another passage.") from exc
    except (ProviderUnavailable, ValueError, httpx.HTTPError, AttributeError, TypeError) as exc:
        raise HTTPException(503, AI_DOWN) from exc
    # Inference can take minutes. Check the admin session and RLS again before writing.
    if not await read(db, admin, "assessment_materials", id=f"eq.{body.material_id}", select="id"):
        raise HTTPException(403, "Administrator access required.")
    try:
        # This RPC alone can bind model provenance. The caller never supplies model output.
        exam = await db.service_rpc(
            "store_generated_exam",
            {
                "p_admin": admin.user_id,
                "p_skill": str(body.skill_id),
                "p_material": str(body.material_id),
                "p_title": body.title,
                "p_minutes": body.minutes,
                "p_domain": body.domain,
                "p_items": items,
                "p_model": model,
            },
        )
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not store the generated draft.") from exc
    return {"id": exam, "model": model}


@router.get("/report")
async def report(
    caller: Caller, db: Database, job_id: UUID | None = None, pdf: bool = False
) -> Any:
    if caller.role != "student":
        raise HTTPException(403, "Student access required.")
    try:
        evidence = await db.rest_as(caller.token, "POST", "rpc/my_assessment_evidence", json={})
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not retrieve the assessment history.") from exc
    if not evidence:
        raise HTTPException(403, "Active student account required.")
    job = None
    if job_id:
        jobs = await read(
            db,
            caller,
            "jobs",
            id=f"eq.{job_id}",
            status="eq.confirmed",
            data_origin="eq.live",
            select="id,title,companies!inner(status,data_origin),job_skills(skill_id,min_level,requirement,skills(name))",
            **{
                "or": "(closes_at.is.null,closes_at.gte.today)",
                "companies.status": "eq.verified",
                "companies.data_origin": "eq.live",
            },
        )
        if not jobs:
            raise HTTPException(404, "Live job unavailable.")
        job = jobs[0]
    try:
        data = analyze(evidence, job)
    except (ValueError, TypeError, KeyError) as exc:
        raise HTTPException(502, "Incomplete assessment evidence. Contact HI Skill.") from exc
    if not pdf:
        return data
    if not data["attempts"]:
        raise HTTPException(404, "No assessment data available yet.")
    return Response(
        await run_in_threadpool(render_pdf, data),
        media_type="application/pdf",
        headers={
            "Content-Disposition": 'attachment; filename="HI-Skill-assessment.pdf"',
            "Cache-Control": "private, no-store",
        },
    )
