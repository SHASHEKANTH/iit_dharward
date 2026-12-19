"""Evidence extraction from uploaded files. Every input is built in memory."""

import io
import json
import zipfile

import pymupdf

from app.analysis.extract import Ocr, extract_bytes

NO_OCR = Ocr(command="Z:/definitely/missing/tesseract.exe")


def pdf(*pages: str) -> bytes:
    doc = pymupdf.open()
    for text in pages:
        page = doc.new_page()
        if text:
            page.insert_text((72, 72), text)
    data = doc.tobytes()
    doc.close()
    return bytes(data)


def zipped(files: dict[str, bytes], compress: int = zipfile.ZIP_DEFLATED) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compress) as zf:
        for name, data in files.items():
            zf.writestr(name, data)
    return buf.getvalue()


def test_pdf_pages_keep_their_numbers_and_scans_are_reported() -> None:
    out = extract_bytes(
        "report.pdf", pdf("Normalised the schema to 3NF", "", "Used B-tree indexes"), NO_OCR
    )
    assert [(c.page, c.method) for c in out.chunks] == [(1, "pdf"), (3, "pdf")]
    assert "3NF" in out.chunks[0].content
    assert out.skipped[0]["reason"].startswith("1 page(s) look scanned")
    assert "OCR isn't installed" in out.skipped[0]["reason"]


def test_damaged_pdf_is_skipped_not_fatal() -> None:
    out = extract_bytes("bad.pdf", b"%PDF-1.4 garbage", NO_OCR)
    assert out.chunks == [] and "couldn't be opened" in out.skipped[0]["reason"]


def test_code_is_chunked_with_line_ranges() -> None:
    code = "\n".join(f"line {i}" for i in range(1, 251)).encode()
    out = extract_bytes("main.py", code, NO_OCR)
    assert [(c.line_start, c.line_end) for c in out.chunks] == [(1, 120), (121, 240), (241, 250)]
    assert out.chunks[1].location == "lines 121-240"


def test_unicode_text_including_kannada_is_kept() -> None:
    out = extract_bytes("notes.md", "ಡೇಟಾಬೇಸ್ ಸಾಮಾನ್ಯೀಕರಣ".encode(), NO_OCR)
    assert out.chunks[0].content == "ಡೇಟಾಬೇಸ್ ಸಾಮಾನ್ಯೀಕರಣ"


def test_binary_and_empty_files_are_skipped_with_reasons() -> None:
    assert "binary" in extract_bytes("blob.txt", b"\x00\x01\x02", NO_OCR).skipped[0]["reason"]
    assert "empty" in extract_bytes("empty.py", b"\n\n", NO_OCR).skipped[0]["reason"]
    assert "Old Office" in extract_bytes("old.doc", b"x", NO_OCR).skipped[0]["reason"]


def test_images_need_ocr() -> None:
    out = extract_bytes("screen.png", b"\x89PNG....", NO_OCR)
    assert out.chunks == [] and "OCR" in out.skipped[0]["reason"]


def test_docx_and_pptx_text_is_read() -> None:
    ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
    body = "<w:body><w:p><w:r><w:t>Designed the ER model</w:t></w:r></w:p></w:body>"
    docx = zipped({"word/document.xml": f"<w:document {ns}>{body}</w:document>".encode()})
    out = extract_bytes("design.docx", docx, NO_OCR)
    assert out.chunks[0].method == "office" and "ER model" in out.chunks[0].content

    a = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"'
    pptx = zipped(
        {
            "ppt/slides/slide2.xml": f"<p {a}><a:p><a:t>Results</a:t></a:p></p>".encode(),
            "ppt/slides/slide1.xml": f"<p {a}><a:p><a:t>Problem</a:t></a:p></p>".encode(),
        }
    )
    out = extract_bytes("talk.pptx", pptx, NO_OCR)
    assert [(c.page, c.content) for c in out.chunks] == [(1, "Problem"), (2, "Results")]


def test_notebook_cells_are_marked() -> None:
    nb = {
        "cells": [
            {"cell_type": "markdown", "source": ["# EDA"]},
            {"cell_type": "code", "source": ["df.describe()"]},
        ]
    }
    out = extract_bytes("eda.ipynb", json.dumps(nb).encode(), NO_OCR)
    assert out.chunks[0].method == "notebook"
    assert "# [code cell]\ndf.describe()" in out.chunks[0].content


def test_zip_reads_source_and_blocks_unsafe_entries() -> None:
    archive = zipped(
        {
            "src/app.py": b"print('hi')",
            "../escape.py": b"x = 1",
            "node_modules/lib/index.js": b"module.exports = 1",
            "inner.zip": b"PK",
            "logo.png": b"\x89PNG",
        }
    )
    out = extract_bytes("project.zip", archive, NO_OCR)
    assert [c.path for c in out.chunks] == ["project.zip/src/app.py"]
    assert any(s["reason"] == "Unsafe path inside the archive" for s in out.skipped)


def test_zip_bomb_ratio_is_refused() -> None:
    out = extract_bytes("bomb.zip", zipped({"a.txt": b"0" * 5_000_000}), NO_OCR)
    assert out.chunks == [] and "ratio" in out.skipped[0]["reason"]


def test_damaged_office_file() -> None:
    out = extract_bytes("x.docx", b"not a zip", NO_OCR)
    assert "damaged" in out.skipped[0]["reason"]
