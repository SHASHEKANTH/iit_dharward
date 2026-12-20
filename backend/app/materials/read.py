"""Turns an uploaded study material into located text, topics and questions.

Deterministic and offline. No AI is involved, so nothing here can invent a
question or a topic: a question is text that follows a question number in a
previous paper, and a topic is a unit or chapter heading, or a skill from the
HI Skill library named in the text.

A PDF page with no text layer is read with Tesseract when it is installed.
When it isn't, the page is listed as needing OCR and is never counted as read.
"""

import io
import re
import subprocess  # noqa: S404 - only for TimeoutExpired from the OCR helper
import zipfile
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

import pymupdf

from app.analysis.extract import (
    MAX_CHUNK_CHARS,
    Chunk,
    Ocr,
    chunk_lines,
    decode_text,
    ext_of,
    extract_office,
)

MAX_PAGES = 300
MAX_CHUNKS = 1000
MAX_QUESTIONS = 500
MAX_TOPICS = 40
ALLOWED = {"pdf", "docx", "pptx", "txt", "md"}
# Below this share of letters in Kannada or Devanagari script, a material is
# treated as English; at or above it, detected topics and questions need review.
REVIEW_SHARE = 0.05


@dataclass
class MaterialText:
    chunks: list[Chunk] = field(default_factory=list)
    pages_total: int = 0
    pages_read: int = 0
    pages_needing_ocr: list[int] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)


def read_material(name: str, data: bytes, ocr: Ocr) -> MaterialText:
    ext = ext_of(name)
    if ext not in ALLOWED:
        out = MaterialText()
        out.skipped.append(f".{ext or '?'} files can't be read. Use PDF, DOCX, PPTX, TXT or MD.")
        return out
    if ext == "pdf":
        return _read_pdf(data, ocr)
    if ext in {"docx", "pptx"}:
        office = extract_office(name, data)
        out = MaterialText(chunks=office.chunks, skipped=[s["reason"] for s in office.skipped])
        if ext == "pptx":
            out.pages_read = len({c.page for c in office.chunks})
            out.pages_total = max(_slide_count(data), out.pages_read)
            if out.pages_total > out.pages_read:
                out.skipped.append(
                    f"{out.pages_total - out.pages_read} slide(s) had no text "
                    "(pictures on slides aren't read)"
                )
        return out
    text = decode_text(data)
    out = MaterialText()
    if text is None:
        out.skipped.append("The file looks binary, not text")
        return out
    lines = chunk_lines(name, text)
    out.chunks = lines.chunks
    out.skipped = [s["reason"] for s in lines.skipped]
    return out


def _slide_count(data: bytes) -> int:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            return sum(1 for n in zf.namelist() if re.fullmatch(r"ppt/slides/slide\d+\.xml", n))
    except zipfile.BadZipFile:
        return 0


def _read_pdf(data: bytes, ocr: Ocr) -> MaterialText:
    out = MaterialText()
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as e:  # noqa: BLE001 - PyMuPDF raises several types for bad files
        out.skipped.append(f"The PDF couldn't be opened ({type(e).__name__})")
        return out
    with doc:
        if doc.needs_pass:
            out.skipped.append("The PDF is password-protected")
            return out
        out.pages_total = doc.page_count
        pages = min(doc.page_count, MAX_PAGES)
        if doc.page_count > MAX_PAGES:
            out.skipped.append(f"Only the first {MAX_PAGES} of {doc.page_count} pages were read")
        blank = 0
        for i in range(pages):
            page = doc.load_page(i)
            text = page.get_text("text").strip()
            method = "pdf"
            if len(text) < 20:
                if not ocr.available:
                    out.pages_needing_ocr.append(i + 1)
                    continue
                try:
                    text = ocr.read(page.get_pixmap(dpi=200).tobytes("png"), "png").strip()
                    method = "ocr"
                except (RuntimeError, subprocess.TimeoutExpired):
                    out.pages_needing_ocr.append(i + 1)
                    continue
                if len(text) < 10:
                    blank += 1
                    continue
            out.pages_read += 1
            out.chunks.append(Chunk("pdf", method, text[:MAX_CHUNK_CHARS], page=i + 1))
        if blank:
            out.skipped.append(f"{blank} page(s) had no readable text, even with OCR")
    return out


# --- language ---------------------------------------------------------------


def languages(chunks: list[Chunk]) -> dict[str, float]:
    """Share of letters in each script, rounded to two places."""
    counts = {"latin": 0, "kannada": 0, "devanagari": 0}
    for c in chunks:
        for ch in c.content:
            o = ord(ch)
            if 0x0C80 <= o <= 0x0CFF:
                counts["kannada"] += 1
            elif 0x0900 <= o <= 0x097F:
                counts["devanagari"] += 1
            elif ch.isascii() and ch.isalpha():
                counts["latin"] += 1
    total = sum(counts.values())
    if not total:
        return {}
    return {k: round(v / total, 2) for k, v in counts.items() if v}


def needs_review(text: str) -> bool:
    return any(0x0C80 <= ord(ch) <= 0x0CFF or 0x0900 <= ord(ch) <= 0x097F for ch in text)


# --- questions ----------------------------------------------------------------

# "Q1.", "Q.1", "Question 1:", "1." and "1)", and the VTU style "1   a. ..."
# where the number is followed straight away by the first part.
_QUESTION = re.compile(
    r"^\s*(?:Q(?:uestion)?\s*\.?\s*(?:No\.?\s*)?(?P<q>\d{1,2}[a-z]?)\s*[.):\-]?"
    r"|(?P<n>\d{1,2})\s*[.)]\s"
    r"|(?P<v>\d{1,2})\s+(?=\(?[a-h][.)]\s))\s*(?P<rest>.*)$",
    re.IGNORECASE,
)
_MARKS = re.compile(
    r"[\[(]\s*(\d{1,3}(?:\.5)?)\s*(?:marks?|m)\s*[\])]"
    r"|(\d{1,3}(?:\.5)?)\s*marks?\s*$"
    r"|\s(\d{1,2})\s*M\s*$",
    re.IGNORECASE,
)
_NOISE = re.compile(r"^\s*(page \d+|\d+\s*/\s*\d+|p\.?t\.?o\.?|\*+|-+)\s*$", re.IGNORECASE)


def find_questions(chunks: list[Chunk]) -> list[dict[str, Any]]:
    """Questions from a previous paper: numbered items with their page and marks.

    Lines before the first question number (the paper's header and
    instructions) are ignored. Sub-parts such as (a) and (b) stay with their
    question. Text that runs onto the next page stays with its question too.
    """
    questions: list[dict[str, Any]] = []
    current: dict[str, Any] | None = None
    last_number = 0

    def close() -> None:
        if current is None:
            return
        text = re.sub(r"[ \t]+", " ", "\n".join(current["lines"])).strip()
        # The marks of a question's parts are added up: (8) + (8) + (4) = 20.
        found = [float(next(g for g in m.groups() if g)) for m in _MARKS.finditer(text)]
        marks = sum(found) if found else None
        text = _MARKS.sub("", text).strip(" \n-–") if found else text
        if len(text) >= 10 and len(questions) < MAX_QUESTIONS:
            questions.append(
                {
                    "number": current["number"],
                    "page": current["page"],
                    "text": text[:4000],
                    "marks": marks if marks and 0 < marks <= 200 else None,
                    "needs_review": needs_review(text),
                }
            )

    for c in chunks:
        for line in c.content.splitlines():
            if not line.strip() or _NOISE.match(line):
                continue
            m = _QUESTION.match(line)
            number = (m.group("q") or m.group("n") or m.group("v")) if m else None
            digits = int(re.sub(r"\D", "", number)) if number else 0
            # A new question must be numbered close after the last one, so a
            # stray "2. " inside an answer or a list of options doesn't split it.
            if (
                m
                and number
                and (
                    current is None
                    or 0 < digits - last_number <= 3
                    or (digits == last_number and number != current["number"])
                )
            ):
                close()
                current = {"number": number, "page": c.page, "lines": [m.group("rest")]}
                last_number = digits
            elif current is not None:
                current["lines"].append(line.strip())
    close()
    return questions


# --- topics -------------------------------------------------------------------

_HEADING = re.compile(
    r"^\s*(unit|module|chapter|lesson|topic|part)\s*[-:]?\s*([0-9]{1,2}|[ivx]{1,5})\b"
    r"\s*[:.\-–]?\s*(.{3,80}?)?\s*$",
    re.IGNORECASE,
)


def _skill_pattern(term: str) -> re.Pattern[str]:
    # Whole words only, and "C" in "C++" or "R" in "R&D" doesn't count.
    return re.compile(rf"(?<![\w+#&]){re.escape(term)}(?![\w+#&])", re.IGNORECASE)


def find_topics(chunks: list[Chunk], library: dict[str, list[str]]) -> list[dict[str, Any]]:
    """Headings ("Unit 3: Normalisation") and library skills named in the text.

    Skills whose name and aliases are all shorter than three characters (such
    as C and R) are left out: they match too many ordinary letters.
    """
    topics: list[dict[str, Any]] = []
    seen: set[str] = set()
    for c in chunks:
        for line in c.content.splitlines():
            m = _HEADING.match(line)
            if not m:
                continue
            title = (m.group(3) or "").strip(" .:-")
            name = f"{m.group(1).title()} {m.group(2).upper()}" + (f": {title}" if title else "")
            key = name.lower()
            if key in seen:
                continue
            seen.add(key)
            topics.append({"name": name, "kind": "heading", "pages": [c.page] if c.page else []})

    mentions: dict[str, int] = defaultdict(int)
    pages: dict[str, set[int]] = defaultdict(set)
    for skill, aliases in library.items():
        terms = [t for t in [skill, *aliases] if len(t) >= 3]
        if not terms:
            continue
        patterns = [_skill_pattern(t) for t in terms]
        for c in chunks:
            hits = sum(len(p.findall(c.content)) for p in patterns)
            if hits:
                mentions[skill] += hits
                if c.page:
                    pages[skill].add(c.page)
    ranked = sorted(mentions, key=lambda s: (-mentions[s], s))
    for skill in ranked:
        topics.append(
            {
                "name": skill,
                "kind": "skill",
                "mentions": mentions[skill],
                "pages": sorted(pages[skill])[:50],
            }
        )
    return topics[:MAX_TOPICS]
