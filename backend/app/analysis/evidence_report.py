"""Evidence reports: student skill development and employer candidate evidence.

Every value comes from stored records returned by the database functions. The
PDFs use tables, a bar chart and page numbers. Default ReportLab fonts are used;
Devanagari and Kannada text may not render correctly in the PDF (the app shows
the same records on screen).
"""

from datetime import UTC, datetime
from html import escape
from io import BytesIO
from typing import Any

from reportlab.graphics.charts.barcharts import VerticalBarChart  # type: ignore[import-untyped]
from reportlab.graphics.shapes import Drawing  # type: ignore[import-untyped]
from reportlab.lib import colors  # type: ignore[import-untyped]
from reportlab.lib.pagesizes import A4  # type: ignore[import-untyped]
from reportlab.lib.styles import getSampleStyleSheet  # type: ignore[import-untyped]
from reportlab.platypus import (  # type: ignore[import-untyped]
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

from app.analysis.verification import LEVEL_LABELS, STATUS_LABELS

PAGE_WIDTH = A4[0] - 84


def _text(value: Any, limit: int = 1500) -> str:
    if value is None:
        return ""
    if isinstance(value, list):
        value = "; ".join(str(v) for v in value)
    text = str(value).strip()
    return text if len(text) <= limit else text[: limit - 1] + "…"


def _join(value: Any, sep: str = "; ") -> str:
    if isinstance(value, list):
        return sep.join(_text(v, 300) for v in value if str(v).strip())
    return _text(value)


def _date(value: Any) -> str:
    if not value:
        return ""
    text = str(value)
    return text[:10]


def _level(value: Any) -> str:
    if value is None:
        return "—"
    try:
        number = int(value)
    except (TypeError, ValueError):
        return str(value)
    return f"{number} · {LEVEL_LABELS.get(number, '')}"


def _status(value: Any) -> str:
    key = str(value or "")
    return STATUS_LABELS.get(key, key.replace("_", " ").title())


def _table(rows: list[list[Any]], widths: list[float], header: list[str]) -> Any:
    styles = getSampleStyleSheet()
    cell = styles["BodyText"].clone("cell")
    cell.fontSize = 8
    cell.leading = 10
    head = styles["BodyText"].clone("head")
    head.fontSize = 8.5
    head.leading = 10
    head.textColor = colors.white
    data: list[list[Any]] = [[Paragraph(escape(h), head) for h in header]]
    for row in rows:
        data.append([Paragraph(escape(_text(c, 600)), cell) for c in row])
    table = Table(data, colWidths=widths, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0E4F49")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#B4BDC6")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F4F7F7")]),
                ("LEFTPADDING", (0, 0), (-1, -1), 4),
                ("RIGHTPADDING", (0, 0), (-1, -1), 4),
                ("TOPPADDING", (0, 0), (-1, -1), 3),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 3),
            ]
        )
    )
    return table


def _bar_chart(title: str, labels: list[str], values: list[float], max_value: float) -> Any:
    if not labels:
        return Spacer(1, 1)
    styles = getSampleStyleSheet()
    drawing = Drawing(PAGE_WIDTH, 175)
    chart = VerticalBarChart()
    chart.x = 30
    chart.y = 35
    chart.height = 115
    chart.width = PAGE_WIDTH - 50
    chart.data = [values]
    chart.categoryAxis.categoryNames = [label[:22] for label in labels]
    chart.categoryAxis.labels.fontSize = 7
    chart.categoryAxis.labels.angle = 20
    chart.valueAxis.valueMin = 0
    chart.valueAxis.valueMax = max(max_value, 1)
    chart.valueAxis.valueStep = 1
    chart.valueAxis.labels.fontSize = 7
    chart.bars[0].fillColor = colors.HexColor("#1A7268")
    chart.barLabels.fontSize = 7
    chart.barLabelFormat = "%g"
    chart.barLabels.nudge = 8
    drawing.add(chart)
    title_style = styles["BodyText"].clone("chart-title")
    title_style.fontSize = 9
    title_style.textColor = colors.HexColor("#0E4F49")
    return [Paragraph(escape(title), title_style), drawing, Spacer(1, 6)]


def _page_footer(label: str) -> Any:
    def draw(canvas: Any, doc: Any) -> None:
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#555555"))
        canvas.drawString(42, 26, label[:110])
        canvas.drawRightString(A4[0] - 42, 26, f"Page {doc.page}")
        canvas.restoreState()

    return draw


def _styles() -> Any:
    styles = getSampleStyleSheet()
    styles["Title"].fontSize = 18
    styles["Title"].textColor = colors.HexColor("#0E4F49")
    styles["Heading2"].fontSize = 12.5
    styles["Heading2"].textColor = colors.HexColor("#0E4F49")
    styles["Heading3"].fontSize = 10
    styles["BodyText"].fontSize = 9
    styles["BodyText"].leading = 12
    return styles


class _Story:
    def __init__(self) -> None:
        self.styles = _styles()
        self.parts: list[Any] = []

    def title(self, text: str) -> None:
        self.parts.append(Paragraph(escape(text), self.styles["Title"]))
        self.parts.append(Spacer(1, 8))

    def h2(self, text: str) -> None:
        self.parts.append(Spacer(1, 10))
        self.parts.append(Paragraph(escape(text), self.styles["Heading2"]))
        self.parts.append(Spacer(1, 4))

    def h3(self, text: str) -> None:
        self.parts.append(Spacer(1, 4))
        self.parts.append(Paragraph(escape(text), self.styles["Heading3"]))

    def p(self, text: str, italic: bool = False) -> None:
        style = self.styles["Italic"] if italic else self.styles["BodyText"]
        self.parts.append(Paragraph(escape(_text(text, 4000)), style))

    def table(self, header: list[str], rows: list[list[Any]], widths: list[float]) -> None:
        if not rows:
            self.p("None recorded.")
            return
        self.parts.append(_table(rows, widths, header))
        self.parts.append(Spacer(1, 6))


def _build(parts: list[Any], footer: str) -> bytes:
    output = BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        title=footer,
        leftMargin=42,
        rightMargin=42,
        topMargin=42,
        bottomMargin=40,
    )
    handler = _page_footer(footer)
    doc.build(parts, onFirstPage=handler, onLaterPages=handler)
    return output.getvalue()


def _explanation(s: _Story, item: dict[str, Any]) -> None:
    name = _text(item.get("name"), 120)
    s.h3(f"{name} — {_text(item.get('title') or name, 120)}")
    s.p(f"Status: {_status(item.get('status'))} | Level: {_level(item.get('level'))}")
    s.p(f"Evidence type: {_text(item.get('evidence_type'), 80) or '—'} | Evaluation method: "
        f"{_text(item.get('method'), 80) or '—'} | Rubric: {_text(item.get('rubric_version'), 20)}")
    s.p(f"Verification date: {_date(item.get('created_at'))}")
    s.p(f"Why: {_text(item.get('explanation'), 2000)}")
    met = item.get("criteria_met") or []
    missed = item.get("criteria_missed") or []
    if met:
        s.p("Criteria met: " + _join(met, " | "))
    if missed:
        s.p("Criteria not met: " + _join(missed, " | "))
    if item.get("limitations"):
        s.p("Evidence limitations: " + _text(item.get("limitations"), 1000))
    history = item.get("evidence_history") or []
    if history:
        for record in history[:10]:
            if not isinstance(record, dict):
                continue
            s.p(
                f"• {_date(record.get('evaluated_at') or record.get('submitted_at'))} | "
                f"{_text(record.get('evidence_type'), 40)} | {_text(record.get('title'), 160)} | "
                f"{_text(record.get('outcome'), 40)} | "
                f"score {_text(record.get('score'), 20) or '—'} | "
                f"{_text(record.get('feedback'), 500)}"
            )


def render_student_report(data: dict[str, Any]) -> bytes:
    s = _Story()
    student = data.get("student") or {}
    profile = data.get("profile") or {}
    claimed = data.get("claimed") or []
    verified = data.get("verified") or []
    history = data.get("history") or []
    evidence = data.get("evidence") or []
    practical = data.get("practical") or []
    projects = data.get("projects") or []
    recommendations = data.get("recommendations") or []
    readiness = data.get("readiness")
    name = _text(student.get("display_name"), 120) or "Student"

    s.title("HI Skill | Student skill development report")
    s.p(f"Candidate: {name}")
    s.p(
        "Profile: "
        + "; ".join(
            part
            for part in [
                _text(profile.get("course"), 120),
                _text(profile.get("specialisation"), 120),
                f"Graduation {profile.get('graduation_year')}"
                if profile.get("graduation_year")
                else "",
                _text(profile.get("target_role"), 80),
            ]
            if part
        )
    )
    s.p(f"Generated from stored HI Skill records on {datetime.now(tz=UTC).date().isoformat()}.")
    s.p(
        "Skill scale: 1 Not assessed · 2 Evidence submitted · 3 Beginner · 4 Developing · "
        "5 Intermediate · 6 Advanced · 7 Expert. Levels use explicit rubric rules, not averages.",
        italic=True,
    )

    s.h2("Claimed skills (SELF-DECLARED)")
    s.table(
        ["Skill", "Claimed level", "Years", "Note", "Label"],
        [
            [
                c.get("name"),
                _level((c.get("claimed_level") or 0) + 2) if c.get("claimed_level") else "—",
                c.get("years_experience"),
                c.get("experience_note"),
                c.get("label") or "SELF-DECLARED",
            ]
            for c in claimed
        ],
        [110, 85, 45, 160, PAGE_WIDTH - 400],
    )

    s.h2("Verified skills and demonstrated proficiency")
    verified_rows = [
        [
            v.get("name"),
            _status(v.get("status")),
            _level(v.get("level")),
            _text(v.get("evidence_type"), 40),
            _text(v.get("method"), 40),
            _date(v.get("created_at")),
        ]
        for v in verified
    ]
    s.table(
        ["Skill", "Verification status", "Demonstrated level", "Evidence type", "Method", "Date"],
        verified_rows,
        [95, 95, 105, 85, 70, PAGE_WIDTH - 450],
    )
    bars = [v for v in verified if v.get("status") == "verified" and v.get("level")]
    parts = _bar_chart(
        "Verified skill levels (1-7)",
        [str(v.get("name")) for v in bars],
        [float(v.get("level") or 0) for v in bars],
        7,
    )
    if isinstance(parts, list):
        s.parts.extend(parts)

    s.h2("Verification explanations")
    for v in verified:
        _explanation(s, v)
    if not verified:
        s.p(
            "No verification decisions yet. Add evidence through assessments, practical "
            "tasks and projects."
        )

    s.h2("Evidence history")
    s.table(
        ["Date", "Skill", "Type", "Title", "Outcome", "Score"],
        [
            [
                _date(e.get("evaluated_at") or e.get("submitted_at") or e.get("created_at")),
                e.get("skill"),
                _text(e.get("evidence_type"), 40),
                e.get("title"),
                _text(e.get("outcome"), 40),
                e.get("score"),
            ]
            for e in evidence
        ],
        [60, 75, 75, 140, 60, PAGE_WIDTH - 410],
    )

    s.h2("Knowledge assessment performance")
    assessments = [e for e in evidence if e.get("evidence_type") == "knowledge_assessment"]
    s.table(
        ["Date", "Skill", "Assessment", "Result", "Score"],
        [
            [
                _date(a.get("evaluated_at") or a.get("submitted_at")),
                a.get("skill"),
                a.get("title"),
                _text(a.get("outcome"), 40),
                a.get("score"),
            ]
            for a in assessments
        ],
        [70, 85, 160, 70, PAGE_WIDTH - 385],
    )

    s.h2("Practical task results")
    s.table(
        ["Date", "Task", "Skill", "Outcome", "Score", "Method", "Feedback"],
        [
            [
                _date(p.get("evaluated_at") or p.get("submitted_at")),
                p.get("task_title"),
                p.get("skill"),
                _text(p.get("outcome") or p.get("status"), 40),
                p.get("score"),
                _text(p.get("evaluation_method"), 40),
                p.get("feedback"),
            ]
            for p in practical
        ],
        [55, 95, 65, 60, 35, 55, PAGE_WIDTH - 365],
    )

    s.h2("Project evaluations")
    review_rows = []
    for project in projects:
        review = project.get("latest_review") or {}
        review_rows.append(
            [
                project.get("title"),
                _text(project.get("project_type"), 40),
                _text(review.get("decision") or "Not reviewed", 50),
                _level(review.get("demonstrated_level")) if review else "—",
                _text(review.get("feedback"), 300),
            ]
        )
    s.table(
        ["Project", "Type", "Review decision", "Level", "Reviewer feedback"],
        review_rows,
        [120, 60, 85, 75, PAGE_WIDTH - 340],
    )

    s.h2("Career readiness")
    if isinstance(readiness, dict):
        s.p(f"Job: {_text(readiness.get('title'), 120) or '—'}")
        s.p(
            f"Job-ready: {'Yes' if readiness.get('job_ready') else 'No'}. "
            f"{readiness.get('met', 0)} of {readiness.get('required', 0)} required skills met; "
            f"{readiness.get('unassessed', 0)} essentials have insufficient evidence."
        )
        s.p(_text(readiness.get("note"), 500), italic=True)
        s.table(
            ["Skill", "Requirement", "Required level", "Demonstrated", "Status", "Next action"],
            [
                [
                    r.get("name"),
                    r.get("requirement"),
                    _level(r.get("required_level")),
                    _level(r.get("actual_level")),
                    _text(r.get("status"), 40),
                    r.get("next_action"),
                ]
                for r in readiness.get("requirements") or []
            ],
            [85, 60, 75, 75, 80, PAGE_WIDTH - 375],
        )
    else:
        s.p("No job selected for the readiness check.")

    s.h2("Skill gaps and learning recommendations")
    s.table(
        [
            "Skill",
            "Weakness",
            "Topic",
            "Learning material",
            "Practical task",
            "Expected outcome",
            "Status",
        ],
        [
            [
                r.get("skill"),
                r.get("weakness"),
                r.get("recommended_topic"),
                r.get("material_title") or "—",
                r.get("practical_task_title") or "—",
                r.get("expected_outcome"),
                _text(r.get("status"), 30),
            ]
            for r in recommendations
        ],
        [65, 95, 70, 75, 75, 100, PAGE_WIDTH - 480],
    )
    for r in recommendations[:20]:
        s.p(
            f"• {r.get('skill')}: {r.get('why_it_matters')} "
            f"Next: {r.get('suggested_reassessment')}"
        )

    s.h2("Improvement and reassessment history")
    s.table(
        ["Date", "Skill", "Status", "Level", "Method", "Explanation"],
        [
            [
                _date(h.get("created_at")),
                h.get("name"),
                _status(h.get("status")),
                _level(h.get("level")),
                _text(h.get("method"), 40),
                h.get("explanation"),
            ]
            for h in history
        ],
        [60, 70, 75, 75, 60, PAGE_WIDTH - 340],
    )
    s.p(
        "This report is generated from stored HI Skill records. "
        "It does not predict hiring outcomes.",
        italic=True,
    )
    return _build(s.parts, f"HI Skill student evidence report | {name}")


def render_candidate_report(data: dict[str, Any]) -> bytes:
    s = _Story()
    student = data.get("student") or {}
    profile = data.get("profile") or {}
    job = data.get("job")
    claimed = data.get("claimed") or []
    verified = data.get("verified") or []
    practical = data.get("practical") or []
    projects = data.get("projects") or []
    assessments = data.get("assessments") or []
    reviews = data.get("reviews") or []
    applications = data.get("applications") or []
    name = _text(student.get("display_name"), 120) or "Candidate"

    s.title("HI Skill | Candidate evidence report")
    s.p(f"Candidate: {name}")
    s.p(
        "Profile: "
        + "; ".join(
            part
            for part in [
                _text(profile.get("education"), 120),
                _text(profile.get("course"), 120),
                _text(profile.get("specialisation"), 120),
                _text(profile.get("experience"), 300),
                _text(profile.get("location"), 80),
            ]
            if part
        )
    )
    if isinstance(job, dict):
        s.p(f"Job: {_text(job.get('title'), 120)}")
    else:
        s.p("Job: not selected for this report.")
    app_text = "; ".join(
        f"{a.get('job_title')} — {_text(a.get('stage'), 30)}" for a in applications
    )
    if app_text:
        s.p(f"Applications: {app_text}")
    s.p(f"Generated from stored HI Skill records on {datetime.now(tz=UTC).date().isoformat()}.")
    s.p(
        "Skill scale: 1 Not assessed · 2 Evidence submitted · 3 Beginner · 4 Developing · "
        "5 Intermediate · 6 Advanced · 7 Expert. Ranking uses job-relevant evidence only.",
        italic=True,
    )

    s.h2("Job-required skills")
    requirements = (job or {}).get("requirements") if isinstance(job, dict) else None
    if requirements:
        s.table(
            [
                "Skill",
                "Requirement",
                "Required level",
                "Demonstrated",
                "Status",
                "Candidate evidence",
            ],
            [
                [
                    r.get("name"),
                    r.get("requirement"),
                    _level(r.get("required_level")),
                    _level(r.get("actual_level")),
                    _text(r.get("status"), 40),
                    r.get("candidate_evidence") or "—",
                ]
                for r in requirements
            ],
            [85, 60, 75, 75, 85, PAGE_WIDTH - 380],
        )
        chart_parts = _bar_chart(
            "Required level vs demonstrated level (1-7)",
            [str(r.get("name")) for r in requirements],
            [float(r.get("actual_level") or 0) for r in requirements],
            7,
        )
        if isinstance(chart_parts, list):
            s.parts.extend(chart_parts)
    else:
        s.p("No job requirements selected. Showing the candidate's evidence only.")

    s.h2("Verified and assessed skills")
    s.table(
        ["Skill", "Status", "Level", "Evidence type", "Method", "Date"],
        [
            [
                v.get("name"),
                _status(v.get("status")),
                _level(v.get("level")),
                _text(v.get("evidence_type"), 40),
                _text(v.get("method"), 40),
                _date(v.get("created_at")),
            ]
            for v in verified
        ],
        [95, 95, 100, 80, 65, PAGE_WIDTH - 435],
    )
    s.h2("Verification explanations")
    for v in verified:
        _explanation(s, v)

    s.h2("Claimed skills (self-declared, not verified)")
    s.table(
        ["Skill", "Claimed level", "Years", "Note", "Label"],
        [
            [
                c.get("name"),
                _level((c.get("claimed_level") or 0) + 2) if c.get("claimed_level") else "—",
                c.get("years_experience"),
                c.get("experience_note"),
                c.get("label") or "SELF-DECLARED",
            ]
            for c in claimed
        ],
        [100, 80, 45, 160, PAGE_WIDTH - 385],
    )

    s.h2("Practical task performance")
    s.table(
        ["Date", "Task", "Skill", "Outcome", "Score", "Method", "Feedback"],
        [
            [
                _date(p.get("evaluated_at") or p.get("submitted_at")),
                p.get("task_title"),
                p.get("skill"),
                _text(p.get("outcome") or p.get("status"), 40),
                p.get("score"),
                _text(p.get("evaluation_method"), 40),
                p.get("feedback"),
            ]
            for p in practical
        ],
        [55, 90, 65, 55, 35, 55, PAGE_WIDTH - 355],
    )

    s.h2("Project evaluations")
    project_rows = []
    for p in projects:
        review = p.get("latest_review") or {}
        project_rows.append(
            [
                p.get("title"),
                _text(p.get("project_type"), 40),
                _text(review.get("decision") or "Not reviewed", 50),
                _level(review.get("demonstrated_level")) if review else "—",
                _text(review.get("feedback"), 300),
            ]
        )
    s.table(
        ["Project", "Type", "Review decision", "Level", "Reviewer feedback"],
        project_rows,
        [120, 60, 85, 75, PAGE_WIDTH - 340],
    )

    s.h2("Assessment performance")
    s.table(
        ["Date", "Assessment", "Score", "Max score"],
        [
            [a.get("title"), _date(a.get("submitted_at")), a.get("score"), a.get("max_score")]
            for a in assessments
        ],
        [190, 85, 80, PAGE_WIDTH - 355],
    )

    s.h2("Missing evidence, strengths and concerns")
    missing = [
        f"{r.get('name')}: {_text(r.get('status'), 40).replace('_', ' ')}"
        for r in (requirements or [])
        if isinstance(r, dict) and r.get("status") != "met"
    ]
    strengths = [f"{v.get('name')} — {_level(v.get('level'))}" for v in verified
                 if v.get("status") == "verified"]
    for p in practical[:10]:
        if p.get("outcome") == "passed":
            strengths.append(f"Passed practical task: {_text(p.get('task_title'), 120)}")
    if missing:
        s.p("Missing or insufficient evidence: " + " | ".join(missing))
    else:
        s.p("No missing required evidence for the selected job.")
    s.p(
        "Strengths from evidence: "
        + (" | ".join(strengths) if strengths else "None recorded yet.")
    )

    s.h2("Authorised reviewer notes")
    if reviews:
        for r in reviews[:20]:
            s.p(
                f"{_date(r.get('created_at'))} | Decision: {_text(r.get('decision'), 40)} | "
                f"Feedback: {_text(r.get('feedback'), 1000) or '—'} | "
                f"Strengths: {_join(r.get('strengths')) or '—'} | "
                f"Concerns: {_join(r.get('concerns')) or '—'}"
            )
    else:
        s.p("No reviewer notes recorded for your company yet.")

    s.h2("Evidence history")
    history_rows = []
    for v in verified:
        for r in v.get("evidence_history") or []:
            if isinstance(r, dict):
                history_rows.append(
                    [
                        _date(r.get("evaluated_at") or r.get("submitted_at")),
                        v.get("name"),
                        _text(r.get("evidence_type"), 40),
                        r.get("title"),
                        _text(r.get("outcome"), 40),
                        r.get("score"),
                    ]
                )
    s.table(
        ["Date", "Skill", "Type", "Title", "Outcome", "Score"],
        history_rows,
        [60, 75, 75, 140, 60, PAGE_WIDTH - 410],
    )
    s.p(
        "This report uses stored records and the selected job's requirements. "
        "College, gender, caste, religion, family background and photographs are not used.",
        italic=True,
    )
    return _build(s.parts, f"HI Skill candidate evidence report | {name}")
