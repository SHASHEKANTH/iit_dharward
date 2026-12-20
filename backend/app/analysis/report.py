"""Render only the server-authorized report, never client-supplied scores."""

from html import escape
from io import BytesIO
from typing import Any

from reportlab.lib.pagesizes import A4  # type: ignore[import-untyped]
from reportlab.lib.styles import getSampleStyleSheet  # type: ignore[import-untyped]
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer  # type: ignore[import-untyped]


def render_pdf(data: dict[str, Any]) -> bytes:
    output = BytesIO()
    doc = SimpleDocTemplate(
        output,
        pagesize=A4,
        title="HI Skill assessment report",
        leftMargin=42,
        rightMargin=42,
        topMargin=45,
        bottomMargin=45,
    )
    styles = getSampleStyleSheet()
    story: list[Any] = []

    def add(value: str, style: str = "BodyText") -> None:
        story.append(Paragraph(escape(value), styles[style]))

    add("HI Skill | Assessment report", "Title")
    add(data["student"], "Heading2")
    add("Graded evidence", "Heading2")
    add(
        "Levels use the latest sufficiently answered graded result for each skill. "
        "Practice is excluded."
    )
    for skill in data["skills"]:
        level = skill["level"]
        add(
            f"{skill['name']} | {skill['label']} | Level "
            f"{level if level is not None else 'unverified'}",
            "Heading3",
        )
        add(f"{skill['answered']} answered. Attempt {skill['attempt']}")
        add(skill["recommendation"])
    for domain, group in data["domains"].items():
        add(
            f"{domain}: {group['correct']} correct, "
            f"{group['answered']} answered of {group['total']}"
        )
    for domain in ("Technical", "Aptitude", "Reasoning"):
        if domain not in data["domains"]:
            add(f"{domain}: Insufficient evidence")
    add("Job readiness", "Heading2")
    job = data["job"]
    if not job:
        add("No job selected. Choose a live job for a requirement comparison.")
    else:
        add(job["title"], "Heading3")
        match = f"{job['percent']}%" if job["percent"] is not None else "Insufficient evidence"
        add(
            f"Measured match: {match}. {job['met']} meet the target among "
            f"{job['measured']} measured of {job['required']} required skills. Unverified excluded."
        )
        for r in job["requirements"]:
            add(
                f"{r['name']} ({r['requirement']}, level {r['minimum']}): {r['status']}. "
                f"{r['recommendation']}"
            )
    add("Examination evidence", "Heading2")
    for attempt in data["attempts"]:
        result = attempt["result"]
        total = result["total"]
        add(attempt["title"] + " | " + attempt["mode"], "Heading3")
        add(f"{attempt['submitted_at']} | {attempt['id']}")
        add(
            f"{total['score']}/{total['max']} ({total['percent']}%). "
            f"{total['unanswered']} unanswered."
        )
        for t in result["topics"]:
            add(f"{t['label']}: {t['score']}/{t['max']} ({t['percent']}%)")
        for a in attempt["answers"]:
            story.append(Spacer(1, 6))
            add(f"{a['skill']} / {a['topic']} | {a['prompt']}")
            add(f"Response: {a['selected'] or 'Unanswered'} | {a['score']}/{a['max']}")
            add(f"Question {a['id']} | {a['source']} | {a['location']} | {a['model']}", "Italic")
    doc.build(story)
    return output.getvalue()
