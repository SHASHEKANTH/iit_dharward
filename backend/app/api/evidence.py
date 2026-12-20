"""Evidence evaluation and PDF reports.

* `POST /evidence/evaluate` asks the configured Ollama model to judge a
  practical submission against the task rubric. Structured output is validated
  and stored through a service RPC. If AI is off, the response says why.
* `GET /reports/student` returns the student's own skill development report.
* `GET /reports/candidate/{student_id}` returns a candidate evidence report to
  a recruiter. The database function checks that the student applied to a job
  owned by the recruiter's company.
"""

import asyncio
from typing import Annotated, Any
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel

from app.ai.factory import code_provider
from app.ai.provider import InvalidOutput, ProviderUnavailable
from app.analysis.evidence_report import render_candidate_report, render_student_report
from app.analysis.verification import AI_UNAVAILABLE, evaluate_submission
from app.core.config import get_settings
from app.core.security import Principal, current_principal
from app.core.supabase import Supabase, SupabaseError, get_supabase


def private_response(response: Response) -> None:
    response.headers["Cache-Control"] = "private, no-store"


router = APIRouter(tags=["evidence"], dependencies=[Depends(private_response)])
Database = Annotated[Supabase, Depends(get_supabase)]
Caller = Annotated[Principal, Depends(current_principal)]
evaluation_slot = asyncio.Semaphore(1)

AI_DOWN = "AI analysis temporarily unavailable."


class EvaluationRequest(BaseModel):
    submission_id: UUID


@router.post("/evidence/evaluate")
async def evaluate_practical(
    body: EvaluationRequest, caller: Caller, db: Database
) -> dict[str, Any]:
    if caller.role != "student":
        raise HTTPException(403, "Student access required.")
    try:
        subs = await db.rest_as(
            caller.token,
            "GET",
            "practical_task_submissions",
            params={
                "id": f"eq.{body.submission_id}",
                "select": "id,task_id,student_id,status,content,submission_url",
            },
        )
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not load the submission.") from exc
    if not subs:
        raise HTTPException(404, "Submission not found.")
    sub = subs[0]
    if sub.get("status") not in {"submitted", "needs_review"}:
        raise HTTPException(409, "This submission is already being evaluated or has a result.")
    try:
        tasks = await db.rest_as(
            caller.token,
            "GET",
            "practical_tasks",
            params={
                "id": f"eq.{sub['task_id']}",
                "status": "eq.published",
                "select": "id,title,description,task_type,requirements,expected_outcome,"
                "constraints,rubric,required_evidence,scoring_criteria,target_level,"
                "pass_percent,rubric_version,skill_id",
            },
        )
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not load the practical task.") from exc
    if not tasks:
        raise HTTPException(404, "Practical task unavailable.")
    task = tasks[0]
    settings = get_settings()
    if settings.ai_provider != "ollama":
        raise HTTPException(503, AI_UNAVAILABLE)
    if evaluation_slot.locked():
        raise HTTPException(429, "Another practical evaluation is running. Try again shortly.")
    try:
        async with (
            evaluation_slot,
            httpx.AsyncClient(timeout=settings.ollama_timeout_seconds) as http,
        ):
            result = await evaluate_submission(
                code_provider(settings, http),
                task,
                str(sub.get("content") or ""),
                sub.get("submission_url"),
            )
    except ProviderUnavailable as exc:
        raise HTTPException(503, AI_UNAVAILABLE) from exc
    except InvalidOutput as exc:
        raise HTTPException(
            422,
            "The AI evaluation did not pass HI Skill's rubric checks, so nothing was saved. "
            "An administrator can review this submission.",
        ) from exc
    except (httpx.HTTPError, ValueError, TypeError, AttributeError) as exc:
        raise HTTPException(503, AI_DOWN) from exc
    try:
        await db.service_rpc(
            "save_practical_evaluation",
            {
                "p_submission": str(body.submission_id),
                "p_evaluator": None,
                "p_method": "ai_rubric",
                "p_outcome": result["outcome"],
                "p_score": result["score"],
                "p_rubric_result": result["rubric_result"],
                "p_feedback": result["feedback"],
                "p_strengths": result["strengths"],
                "p_improvements": result["improvements"],
                "p_model": result["model"],
                "p_rubric_version": task.get("rubric_version") or "v1",
            },
        )
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not store the evaluation.") from exc
    return {
        "submission_id": str(body.submission_id),
        "outcome": result["outcome"],
        "score": result["score"],
        "rubric_result": result["rubric_result"],
        "feedback": result["feedback"],
        "strengths": result["strengths"],
        "improvements": result["improvements"],
        "model": result["model"],
    }


@router.get("/reports/student")
async def student_report(
    caller: Caller,
    db: Database,
    job_id: UUID | None = None,
    pdf: bool = True,
) -> Any:
    if caller.role != "student":
        raise HTTPException(403, "Student access required.")
    try:
        data = await db.rest_as(
            caller.token,
            "POST",
            "rpc/student_evidence_portfolio",
            json={"p_job": str(job_id) if job_id else None},
        )
        users = await db.rest_as(
            caller.token,
            "GET",
            "users",
            params={"id": f"eq.{caller.user_id}", "select": "display_name"},
        )
        profiles = await db.rest_as(
            caller.token,
            "GET",
            "student_profiles",
            params={
                "user_id": f"eq.{caller.user_id}",
                "select": "education,course,specialisation,graduation_year,target_role,"
                "about,location,github_url,portfolio_url",
            },
        )
    except (SupabaseError, httpx.HTTPError) as exc:
        raise HTTPException(502, "Could not retrieve evidence records.") from exc
    if not isinstance(data, dict):
        raise HTTPException(403, "Active student account required.")
    data["student"] = users[0] if users else {}
    data["profile"] = profiles[0] if profiles else {}
    headers = {"Cache-Control": "private, no-store"}
    if not pdf:
        return data
    rendered = await run_in_threadpool(render_student_report, data)
    return Response(
        rendered,
        media_type="application/pdf",
        headers={
            **headers,
            "Content-Disposition": 'attachment; filename="HI-Skill-student-evidence-report.pdf"',
        },
    )


@router.get("/reports/candidate/{student_id}")
async def candidate_report(
    student_id: UUID,
    caller: Caller,
    db: Database,
    job_id: UUID | None = None,
    application_id: UUID | None = None,
    pdf: bool = True,
) -> Any:
    if caller.role != "recruiter":
        raise HTTPException(403, "Recruiter access required.")
    try:
        data = await db.rest_as(
            caller.token,
            "POST",
            "rpc/recruiter_candidate_evidence",
            json={
                "p_student": str(student_id),
                "p_job": str(job_id) if job_id else None,
                "p_application": str(application_id) if application_id else None,
            },
        )
    except SupabaseError as exc:
        if exc.status in (400, 403):
            raise HTTPException(
                403,
                "Candidate evidence is available only for students who applied to your "
                "company's jobs.",
            ) from exc
        raise HTTPException(502, "Could not retrieve candidate evidence.") from exc
    except httpx.HTTPError as exc:
        raise HTTPException(502, "Could not retrieve candidate evidence.") from exc
    if not isinstance(data, dict) or not data.get("student"):
        raise HTTPException(404, "Candidate not found.")
    headers = {"Cache-Control": "private, no-store"}
    if not pdf:
        return data
    rendered = await run_in_threadpool(render_candidate_report, data)
    name = (data.get("student") or {}).get("display_name") or "candidate"
    safe = (
        "".join(ch for ch in str(name) if ch.isalnum() or ch in "-_ ")[:40].strip()
        or "candidate"
    )
    return Response(
        rendered,
        media_type="application/pdf",
        headers={
            **headers,
            "Content-Disposition": f'attachment; filename="HI-Skill-candidate-{safe}.pdf"',
        },
    )
