"""Study materials: text by page, OCR status, language, questions and topics.

Every input is built in memory. OCR is pointed at a missing binary, as on a
machine without Tesseract, so scanned pages must come back as "needs OCR".
"""

from app.analysis.extract import Chunk
from app.materials.read import find_questions, find_topics, languages, read_material
from tests.test_extract import NO_OCR, pdf, zipped

PAPER = [
    "VTU B.E. Fifth Semester Examination, 2024\nDatabase Management Systems\n"
    "Time: 3 hrs  Max. Marks: 100\nNote: Answer any FIVE full questions.\n"
    "Q1. a) Explain the three-schema architecture. (6 marks)\n"
    "b) What is a weak entity? Give an example. [4 marks]\n"
    "Q2. Define normalisation and explain 3NF with an example. 10 Marks\n"
    "Page 1",
    "Q3. Write SQL queries for the following:\n"
    "1. List employees earning more than their manager\n"
    "2. Count orders per customer\n"
    "(10 marks)\n"
    "Q4. Explain the ACID properties of a transaction.",
]


def chunks(*pages: str) -> list[Chunk]:
    return [Chunk("paper.pdf", "pdf", text, page=i + 1) for i, text in enumerate(pages)]


def test_pdf_pages_are_read_and_scanned_pages_need_ocr() -> None:
    out = read_material(
        "paper.pdf", pdf("Unit 1: Relational model and keys", "", "SQL joins and grouping"), NO_OCR
    )
    assert out.pages_total == 3 and out.pages_read == 2
    assert out.pages_needing_ocr == [2]
    assert [c.page for c in out.chunks] == [1, 3]


def test_damaged_and_locked_files_are_reported() -> None:
    out = read_material("x.pdf", b"not a pdf", NO_OCR)
    assert not out.chunks and "couldn't be opened" in out.skipped[0]
    assert "can't be read" in read_material("x.exe", b"MZ", NO_OCR).skipped[0]
    assert "binary" in read_material("notes.txt", b"\x00\x01\x02", NO_OCR).skipped[0]


def test_slides_keep_their_numbers_and_empty_slides_are_counted() -> None:
    a = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    pptx = zipped(
        {
            "ppt/slides/slide1.xml": f"<p {a}><a:p><a:t>Indexing</a:t></a:p></p>".encode(),
            "ppt/slides/slide2.xml": f"<p {a}></p>".encode(),
            "ppt/slides/slide3.xml": f"<p {a}><a:p><a:t>B+ trees</a:t></a:p></p>".encode(),
        }
    )
    out = read_material("lecture.pptx", pptx, NO_OCR)
    assert out.pages_total == 3 and out.pages_read == 2
    assert [c.page for c in out.chunks] == [1, 3]
    assert "1 slide(s) had no text" in out.skipped[0]


def test_word_and_markdown_keep_line_numbers() -> None:
    ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    body = "<w:body><w:p><w:r><w:t>Normal forms</w:t></w:r></w:p></w:body>"
    docx = zipped({"word/document.xml": f"<w:document {ns}>{body}</w:document>".encode()})
    out = read_material("notes.docx", docx, NO_OCR)
    assert out.chunks[0].line_start == 1 and out.pages_total == 0
    md = read_material("notes.md", b"# Joins\nInner and outer joins", NO_OCR)
    assert (md.chunks[0].line_start, md.chunks[0].line_end) == (1, 2)


def test_questions_have_numbers_pages_marks_and_parts() -> None:
    qs = find_questions(chunks(*PAPER))
    assert [q["number"] for q in qs] == ["1", "2", "3", "4"]
    assert [q["page"] for q in qs] == [1, 1, 2, 2]
    # The header and instructions before Q1 are not a question.
    assert "Max. Marks" not in qs[0]["text"]
    # Sub-parts stay with their question, and their marks are added up.
    assert "weak entity" in qs[0]["text"] and qs[0]["marks"] == 10
    assert qs[1]["marks"] == 10 and "Marks" not in qs[1]["text"]
    # A numbered list inside Q3 doesn't split it into new questions.
    assert "Count orders per customer" in qs[2]["text"] and qs[2]["marks"] == 10
    assert qs[3]["marks"] is None
    assert not any(q["needs_review"] for q in qs)
    assert all("Page 1" not in q["text"] for q in qs)


def test_a_question_running_onto_the_next_page_keeps_its_first_page() -> None:
    qs = find_questions(
        chunks("1. Explain deadlock and the four conditions", "needed for it to occur.")
    )
    assert len(qs) == 1 and qs[0]["page"] == 1 and "four conditions" in qs[0]["text"]
    assert "needed for it" in qs[0]["text"]


def test_no_questions_are_invented_from_plain_notes() -> None:
    assert find_questions(chunks("Normalisation removes redundancy.\nIt has several forms.")) == []


def test_kannada_questions_are_kept_and_marked_for_review() -> None:
    qs = find_questions(chunks("1. ಸಾಮಾನ್ಯೀಕರಣವನ್ನು ವಿವರಿಸಿ (5 marks)"))
    assert qs[0]["needs_review"] and qs[0]["marks"] == 5
    assert "ಸಾಮಾನ್ಯೀಕರಣ" in qs[0]["text"]
    share = languages(chunks("ಸಾಮಾನ್ಯೀಕರಣ normal"))
    assert share["kannada"] > 0.5 and share["latin"] > 0


def test_topics_come_from_headings_and_library_skills() -> None:
    library = {"SQL": ["structured query language"], "Python": [], "C": [], "C++": []}
    text = chunks(
        "Unit 2: Normalisation and functional dependencies\nSQL is used for queries.",
        "Chapter IV - Transactions\nMore SQL. Written in C++ for speed. Grade C students. R&D",
    )
    topics = find_topics(text, library)
    headings = [t["name"] for t in topics if t["kind"] == "heading"]
    assert headings == [
        "Unit 2: Normalisation and functional dependencies",
        "Chapter IV: Transactions",
    ]
    skills = {t["name"]: t for t in topics if t["kind"] == "skill"}
    assert skills["SQL"]["mentions"] == 2 and skills["SQL"]["pages"] == [1, 2]
    # "C" is too short to match safely, and Python isn't mentioned at all.
    assert set(skills) == {"SQL", "C++"}


def test_vtu_style_numbering_with_parts_on_the_same_line() -> None:
    qs = find_questions(
        chunks(
            "Module - 1\n"
            "1   a. Define database.   (08 Marks)\n"
            "    b. Explain the three-schema architecture.   (08 Marks)\n"
            "    c. What is a weak entity type?   (04 Marks)\n"
            "2   a. Draw an ER diagram for a university database.   (10 Marks)\n"
            "    b. Explain the types of attributes.   (10 Marks)"
        )
    )
    assert [(q["number"], q["marks"]) for q in qs] == [("1", 20), ("2", 20)]
    assert qs[0]["text"].startswith("a. Define database.") and "weak entity" in qs[0]["text"]
    topics = find_topics(chunks("Module - 1\nUnit 3: Joins"), {})
    assert [t["name"] for t in topics] == ["Module 1", "Unit 3: Joins"]
