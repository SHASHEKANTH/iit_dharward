"""Tests for evidence-based verification helpers, fairness and reports."""

import asyncio
from typing import Any
from unittest.mock import AsyncMock
from uuid import uuid4

import pymupdf
import pytest
from fastapi.testclient import TestClient

from app.ai.provider import InvalidOutput, ProviderUnavailable
from app.analysis.evidence_report import render_candidate_report, render_student_report
from app.analysis.verification import (
    LEVEL_LABELS,
    STATUS_LABELS,
    build_prompt,
    evaluate_submission,
    outcome_from_score,
    rank_candidates,
    rubric_criteria,
)
from app.core.security import Principal, current_principal
from app.core.supabase import SupabaseError, get_supabase
from app.main import create_app
from tests.fakes import ScriptedProvider


def task() -> dict[str, Any]:
    return {
        "title": "Clean a sales table",
        "description": "Clean the given CSV and report totals.",
        "task_type": "data_analysis",
        "requirements": "Handle missing values and duplicates.",
        "expected_outcome": "A clean table with totals.",
        "constraints": "Use Python or a spreadsheet.",
        "rubric": [{"criterion": "Handles missing values"}, {"criterion": "Explains choices"}],
        "required_evidence": "Submission text explaining the steps.",
        "scoring_criteria": "Each criterion 0-10 points.",
        "target_level": 4,
        "pass_percent": 60,
        "rubric_version": "v1",
        "skill_id": str(uuid4()),
    }


def evaluation_answer(**over: Any) -> dict[str, Any]:
    return {
        "criteria": [
            {
                "criterion": "Handles missing values",
                "met": True,
                "points": 8,
                "comment": "Drops empty rows before summing.",
            },
            {
                "criterion": "Explains choices",
                "met": True,
                "points": 6,
                "comment": "Brief but clear explanation.",
            },
        ],
        "strengths": ["Correct missing-value handling"],
        "improvements": ["Explain why duplicates were removed"],
        "feedback": "Your work handles missing values and gives correct totals. "
        "Explain duplicate removal next.",
    } | over


def test_rubric_criteria_accepts_strings_and_objects() -> None:
    assert rubric_criteria(["One", {"criterion": "Two"}, {"name": "Three"}]) == [
        "One",
        "Two",
        "Three",
    ]
    assert rubric_criteria(None) == ["Meets the task requirements"]
    assert LEVEL_LABELS[7] == "Expert"
    assert STATUS_LABELS["partially_demonstrated"] == "Partially demonstrated"


def test_outcome_thresholds() -> None:
    assert outcome_from_score(60, 60) == "passed"
    assert outcome_from_score(30, 60) == "partially_passed"
    assert outcome_from_score(29.9, 60) == "not_passed"


def test_prompt_is_blinded_and_ignores_student_identity() -> None:
    t = task() | {"college": "Secret College", "student_name": "Secret Student", "gender": "x"}
    prompt = build_prompt(t, "My work: drop blanks, sum sales.", None)
    assert "Secret College" not in prompt.user
    assert "Secret Student" not in prompt.user
    assert "college" not in prompt.user.casefold()
    assert "Handles missing values" in prompt.user
    assert prompt.version == "practical-rubric-v1"


def test_evaluation_validates_rubric_and_scores_points() -> None:
    bad = evaluation_answer()
    bad["criteria"][0]["criterion"] = "Something else"
    good = evaluation_answer()
    provider = ScriptedProvider([bad, good])
    result = asyncio.run(
        evaluate_submission(provider, task(), "I removed blank rows and summed sales.", None)
    )
    assert result["score"] == 70.0
    assert result["outcome"] == "passed"
    assert len(provider.prompts) == 2
    assert result["model"]["attempt"] == 2
    assert result["rubric_result"][0]["criterion"] == "Handles missing values"
    assert result["strengths"] and result["improvements"]
    assert len(result["feedback"]) >= 20


def test_evaluation_rejects_all_met_below_pass_and_missed_above_pass() -> None:
    low = evaluation_answer()
    low["criteria"][0]["points"] = 1
    low["criteria"][1]["points"] = 2
    provider = ScriptedProvider([low, low])
    with pytest.raises(InvalidOutput):
        asyncio.run(evaluate_submission(provider, task(), "short work explanation", None))

    inconsistent = evaluation_answer()
    inconsistent["criteria"][0]["met"] = False
    provider = ScriptedProvider([inconsistent, inconsistent])
    with pytest.raises(InvalidOutput):
        asyncio.run(evaluate_submission(provider, task(), "short work explanation", None))


def test_evaluation_reports_missing_or_unavailable_ai() -> None:
    provider = ScriptedProvider([], available=False)
    with pytest.raises(ProviderUnavailable):
        asyncio.run(evaluate_submission(provider, task(), "some submitted work here", None))


def test_candidate_ranking_ignores_college_gender_and_photo() -> None:
    base = [
        {
            "student_id": str(uuid4()),
            "display_name": "A",
            "required_total": 4,
            "required_met": 2,
            "practical_passed": 1,
            "projects_reviewed": 1,
            "assessments_completed": 2,
            "verified_skills": 2,
            "college": "Top Institute",
            "gender": "female",
            "photograph": "x.jpg",
        },
        {
            "student_id": str(uuid4()),
            "display_name": "B",
            "required_total": 4,
            "required_met": 3,
            "practical_passed": 1,
            "projects_reviewed": 0,
            "assessments_completed": 1,
            "verified_skills": 3,
            "college": "Unknown College",
            "gender": "male",
            "photograph": None,
        },
    ]
    ranked = rank_candidates(base)
    assert [r["required_met"] for r in ranked] == [3, 2]
    assert ranked[0]["rank"] == 1 and ranked[1]["rank"] == 2
    assert "college" not in ranked[0] and "gender" not in ranked[0]
    assert "photograph" not in ranked[0]
    flipped = [dict(r, college="Other", gender="other", photograph="y.jpg") for r in base]
    assert [r["student_id"] for r in rank_candidates(flipped)] == [r["student_id"] for r in ranked]
    assert rank_candidates([]) == []


def test_student_pdf_report_renders_real_fields() -> None:
    data = {
        "student": {"display_name": "Asha Rao"},
        "profile": {"course": "B.Sc Computer Science", "target_role": "Data Analyst"},
        "claimed": [
            {
                "name": "SQL",
                "claimed_level": 2,
                "years_experience": 1,
                "experience_note": "College project",
                "label": "SELF-DECLARED",
            }
        ],
        "verified": [
            {
                "decision_id": str(uuid4()),
                "name": "Python",
                "status": "verified",
                "level": 5,
                "evidence_type": "combined",
                "title": "Python",
                "explanation": "Python is verified at level 5.",
                "criteria_met": ["Graded knowledge assessment reached level 5 (82%)"],
                "criteria_missed": [],
                "limitations": "Advanced algorithms have not yet been assessed.",
                "method": "deterministic_rubric",
                "rubric_version": "v1",
                "created_at": "2026-12-20T10:00:00+00:00",
            }
        ],
        "history": [
            {
                "name": "Python",
                "status": "verified",
                "level": 5,
                "method": "deterministic_rubric",
                "explanation": "Verified at level 5.",
                "created_at": "2026-12-20T10:00:00+00:00",
            }
        ],
        "evidence": [
            {
                "skill": "Python",
                "evidence_type": "knowledge_assessment",
                "title": "Python basics exam",
                "outcome": "passed",
                "score": 82,
                "submitted_at": "2026-12-19T10:00:00+00:00",
            }
        ],
        "practical": [
            {
                "task_title": "Clean a sales table",
                "skill": "Python",
                "outcome": "passed",
                "score": 88,
                "evaluation_method": "ai_rubric",
                "feedback": "Handled missing values well.",
                "evaluated_at": "2026-12-20T10:00:00+00:00",
            }
        ],
        "projects": [
            {
                "title": "Sales analyser",
                "project_type": "data_analysis",
                "latest_review": {
                    "decision": "verified",
                    "demonstrated_level": 5,
                    "feedback": "Clear processing and explanation.",
                },
            }
        ],
        "recommendations": [
            {
                "skill": "SQL",
                "weakness": "You missed 2 of 4 questions on \"JOINs\".",
                "recommended_topic": "JOINs",
                "material_title": "DBMS notes",
                "practical_task_title": "Write join queries",
                "expected_outcome": "Answer JOIN questions correctly.",
                "why_it_matters": "It affects SQL evidence.",
                "suggested_reassessment": "Retake the SQL assessment.",
                "status": "active",
            }
        ],
        "readiness": {
            "title": "Junior Data Analyst",
            "job_ready": False,
            "met": 1,
            "required": 2,
            "unassessed": 1,
            "note": "Shown as ready only when every essential skill is verified.",
            "requirements": [
                {
                    "name": "SQL",
                    "requirement": "required",
                    "required_level": 5,
                    "actual_level": 4,
                    "status": "below_required",
                    "next_action": "Reach level 5 in SQL.",
                }
            ],
        },
        "answers_should_not_be_used": "ignored",
    }
    raw = render_student_report(data)
    assert raw.startswith(b"%PDF")
    with pymupdf.open(stream=raw, filetype="pdf") as doc:  # type: ignore[no-untyped-call]
        text = " ".join(page.get_text() for page in doc)
    assert "Asha Rao" in text and "SELF-DECLARED" in text
    assert "Intermediate" in text and "Python" in text
    assert "Page 1" in text
    assert "Junior Data Analyst" in text


def test_candidate_pdf_report_renders_job_requirements() -> None:
    data = {
        "student": {"display_name": "Ravi Kumar"},
        "profile": {"education": "B.E", "course": "IT", "experience": "One internship"},
        "job": {
            "id": str(uuid4()),
            "title": "Python Developer",
            "requirements": [
                {
                    "name": "Python",
                    "requirement": "required",
                    "required_level": 5,
                    "actual_level": 5,
                    "status": "met",
                    "candidate_evidence": "Python is verified at level 5.",
                },
                {
                    "name": "SQL",
                    "requirement": "required",
                    "required_level": 4,
                    "actual_level": None,
                    "status": "insufficient_evidence",
                    "candidate_evidence": None,
                },
            ],
        },
        "claimed": [{"name": "Python", "claimed_level": 3, "label": "SELF-DECLARED"}],
        "verified": [
            {
                "name": "Python",
                "status": "verified",
                "level": 5,
                "evidence_type": "combined",
                "explanation": "Python is verified at level 5.",
                "criteria_met": ["Passed practical task"],
                "criteria_missed": ["No reviewed project at this level."],
                "limitations": "Practical ability has not been passed.",
                "method": "deterministic_rubric",
                "rubric_version": "v1",
                "created_at": "2026-12-20T10:00:00+00:00",
                "evidence_history": [
                    {
                        "evidence_type": "practical_task",
                        "title": "Write a parser",
                        "outcome": "passed",
                        "score": 85,
                        "evaluated_at": "2026-12-20T10:00:00+00:00",
                    }
                ],
            }
        ],
        "practical": [
            {
                "task_title": "Write a parser",
                "skill": "Python",
                "outcome": "passed",
                "score": 85,
                "evaluation_method": "ai_rubric",
                "feedback": "Good edge case handling.",
                "evaluated_at": "2026-12-20T10:00:00+00:00",
            }
        ],
        "projects": [
            {
                "title": "Log parser",
                "project_type": "software",
                "latest_review": {"decision": "verified", "demonstrated_level": 4,
                                  "feedback": "Solid work."},
            }
        ],
        "assessments": [
            {"title": "Python exam", "score": 82, "max_score": 100,
             "submitted_at": "2026-12-19T10:00:00+00:00"}
        ],
        "reviews": [
            {"decision": "shortlisted", "feedback": "Strong evidence.", "strengths": ["Python"],
             "concerns": ["SQL missing"], "created_at": "2026-12-20T11:00:00+00:00"}
        ],
        "applications": [{"job_title": "Python Developer", "stage": "shortlisted"}],
    }
    raw = render_candidate_report(data)
    assert raw.startswith(b"%PDF")
    with pymupdf.open(stream=raw, filetype="pdf") as doc:  # type: ignore[no-untyped-call]
        text = " ".join(page.get_text() for page in doc)
    assert "Ravi Kumar" in text and "Python Developer" in text
    assert "insufficient evidence" in text.casefold() or "insufficient_evidence" in text
    assert "Strong evidence." in text
    assert "Page 1" in text


def client_for(role: str, db: AsyncMock) -> TestClient:
    app = create_app()
    app.dependency_overrides[get_supabase] = lambda: db
    app.dependency_overrides[current_principal] = lambda: Principal(
        str(uuid4()), role, "aal2", "caller"
    )
    return TestClient(app)


def test_report_authorization_and_student_pdf() -> None:
    db = AsyncMock()
    assert client_for("recruiter", db).get("/api/v1/reports/student").status_code == 403
    blocked = client_for("student", db).get("/api/v1/reports/candidate/" + str(uuid4()))
    assert blocked.status_code == 403
    db.rest_as.assert_not_called()

    student = client_for("student", db)
    portfolio: dict[str, list[object]] = {
        "claimed": [],
        "verified": [],
        "history": [],
        "evidence": [],
        "practical": [],
        "projects": [],
        "recommendations": [],
    }
    db.rest_as.side_effect = [portfolio, [{"display_name": "Asha"}], [{"course": "B.Sc"}]]
    r = student.get("/api/v1/reports/student?pdf=false")
    assert r.status_code == 200
    assert r.json()["student"]["display_name"] == "Asha"
    args = db.rest_as.call_args_list[0].args
    assert args[:3] == ("caller", "POST", "rpc/student_evidence_portfolio")
    db.rest_as.side_effect = [portfolio, [{"display_name": "Asha"}], [{"course": "B.Sc"}]]
    pdf = student.get("/api/v1/reports/student?pdf=true")
    assert pdf.status_code == 200
    assert pdf.headers["content-type"] == "application/pdf"
    assert pdf.headers["cache-control"] == "private, no-store"
    assert pdf.content.startswith(b"%PDF")


def test_candidate_report_requires_authorized_applicant() -> None:
    db = AsyncMock()
    recruiter = client_for("recruiter", db)
    db.rest_as.side_effect = SupabaseError(403, "Recruiter access required")
    r = recruiter.get("/api/v1/reports/candidate/" + str(uuid4()))
    assert r.status_code == 403
    assert "applied" in r.json()["detail"]
    db.rest_as.side_effect = [
        {
            "student": {"display_name": "Ravi"},
            "profile": {},
            "verified": [],
            "claimed": [],
            "practical": [],
            "projects": [],
            "assessments": [],
            "reviews": [],
            "applications": [],
            "job": None,
        }
    ]
    data = recruiter.get("/api/v1/reports/candidate/" + str(uuid4()) + "?pdf=false")
    assert data.status_code == 200 and data.json()["student"]["display_name"] == "Ravi"


def test_evaluate_endpoint_uses_rubric_and_service_rpc(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    db = AsyncMock()
    student = client_for("student", db)
    submission = str(uuid4())
    task_id = str(uuid4())
    assert client_for("admin", db).post(
        "/api/v1/evidence/evaluate", json={"submission_id": submission}
    ).status_code == 403
    db.rest_as.side_effect = [[], []]
    assert student.post(
        "/api/v1/evidence/evaluate", json={"submission_id": submission}
    ).status_code == 404
    db.rest_as.side_effect = [
        [{"id": submission, "task_id": task_id, "student_id": str(uuid4()),
          "status": "submitted", "content": "some work", "submission_url": None}],
        [],
    ]
    assert student.post(
        "/api/v1/evidence/evaluate", json={"submission_id": submission}
    ).status_code == 404
    db.rest_as.side_effect = [
        [{"id": submission, "task_id": task_id, "student_id": str(uuid4()),
          "status": "evaluated", "content": "some work", "submission_url": None}],
    ]
    assert student.post(
        "/api/v1/evidence/evaluate", json={"submission_id": submission}
    ).status_code == 409

    db.rest_as.side_effect = [
        [{"id": submission, "task_id": task_id, "student_id": str(uuid4()),
          "status": "submitted", "content": "some work", "submission_url": None}],
        [task()],
    ]
    result = {
        "outcome": "passed",
        "score": 70.0,
        "rubric_result": [{"criterion": "Handles missing values", "met": True, "points": 8}],
        "feedback": "Good work on missing values and clear steps.",
        "strengths": ["Missing values handled"],
        "improvements": ["Explain duplicate removal"],
        "model": {"model": "test", "digest": "d"},
    }
    fake = AsyncMock(return_value=result)
    monkeypatch.setattr("app.api.evidence.evaluate_submission", fake)
    r = student.post("/api/v1/evidence/evaluate", json={"submission_id": submission})
    assert r.status_code == 200 and r.json()["outcome"] == "passed"
    name, args = db.service_rpc.call_args.args
    assert name == "save_practical_evaluation"
    assert args["p_method"] == "ai_rubric" and args["p_evaluator"] is None
    assert args["p_submission"] == submission and args["p_score"] == 70.0

    db.rest_as.side_effect = [
        [{"id": submission, "task_id": task_id, "student_id": str(uuid4()),
          "status": "submitted", "content": "some work", "submission_url": None}],
        [task()],
    ]
    monkeypatch.setattr(
        "app.api.evidence.evaluate_submission", AsyncMock(side_effect=ProviderUnavailable("off"))
    )
    r = student.post("/api/v1/evidence/evaluate", json={"submission_id": submission})
    assert r.status_code == 503
    db.service_rpc.assert_called_once()
    assert "AI" in r.json()["detail"]
