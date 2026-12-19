"""Turns uploaded evidence into passages with exact locations.

Deterministic and offline: PyMuPDF for PDFs, the standard library for Office
files, notebooks, text and ZIP archives, and the Tesseract command for images
and scanned pages when it is installed. Nothing here runs uploaded code.
"""

import io
import json
import re
import shutil
import subprocess  # noqa: S404 - runs only the Tesseract binary, with fixed arguments
import tempfile
import zipfile
from dataclasses import dataclass, field
from pathlib import Path, PurePosixPath
from xml.etree import ElementTree  # noqa: S405 - parses Office XML from a size-checked ZIP

import pymupdf

LINES_PER_CHUNK = 120
MAX_LINES_PER_FILE = 2_000
MAX_CHUNK_CHARS = 12_000
MAX_ZIP_ENTRIES = 300
MAX_ZIP_TOTAL = 30 * 1024 * 1024
MAX_ZIP_RATIO = 100
MAX_PDF_PAGES = 60

CODE_EXTENSIONS = {
    "py",
    "js",
    "jsx",
    "ts",
    "tsx",
    "java",
    "c",
    "h",
    "cpp",
    "hpp",
    "cs",
    "go",
    "rs",
    "rb",
    "php",
    "kt",
    "swift",
    "sql",
    "html",
    "css",
    "scss",
    "sh",
    "r",
    "ipynb",
}
TEXT_EXTENSIONS = CODE_EXTENSIONS | {"txt", "md", "csv", "json", "yml", "yaml", "xml", "svg"}
OFFICE_EXTENSIONS = {"docx", "pptx", "xlsx", "odt"}
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp", "gif"}
SKIP_DIRS = {
    "node_modules",
    ".git",
    "dist",
    "build",
    "out",
    "target",
    "venv",
    ".venv",
    "env",
    "__pycache__",
    "vendor",
    ".next",
    ".idea",
    ".vscode",
    "coverage",
    "site-packages",
}


@dataclass
class Chunk:
    path: str
    method: str
    content: str
    page: int | None = None
    line_start: int | None = None
    line_end: int | None = None

    @property
    def location(self) -> str:
        if self.page:
            return f"page {self.page}"
        if self.line_start:
            return f"lines {self.line_start}-{self.line_end}"
        return "whole file"


@dataclass
class Extracted:
    chunks: list[Chunk] = field(default_factory=list)
    skipped: list[dict[str, str]] = field(default_factory=list)

    def skip(self, path: str, reason: str) -> None:
        self.skipped.append({"path": path, "reason": reason})

    def extend(self, other: "Extracted") -> None:
        self.chunks.extend(other.chunks)
        self.skipped.extend(other.skipped)


def ext_of(name: str) -> str:
    return name.rsplit(".", 1)[-1].lower() if "." in name else ""


def is_skipped_path(path: str) -> bool:
    return any(part in SKIP_DIRS or part.startswith(".") for part in PurePosixPath(path).parts[:-1])


class Ocr:
    """Optional OCR through the Tesseract command line."""

    def __init__(self, command: str = "", languages: str = "eng") -> None:
        self.command = command or shutil.which("tesseract") or ""
        self.languages = languages

    @property
    def available(self) -> bool:
        return bool(self.command) and Path(self.command).exists()

    def read(self, image: bytes, suffix: str) -> str:
        if not self.available:
            raise RuntimeError("OCR isn't installed")
        with tempfile.TemporaryDirectory() as tmp:
            src = Path(tmp) / f"page.{suffix}"
            src.write_bytes(image)
            result = subprocess.run(  # noqa: S603 - fixed binary and arguments, no shell
                [self.command, str(src), "stdout", "-l", self.languages],
                capture_output=True,
                timeout=120,
                check=False,
            )
        if result.returncode != 0:
            if self.languages != "eng":
                # A language pack may be missing: fall back to English only.
                return Ocr(self.command, "eng").read(image, suffix)
            raise RuntimeError(result.stderr.decode("utf-8", "replace")[:200])
        return result.stdout.decode("utf-8", "replace")


def decode_text(data: bytes) -> str | None:
    """Returns text, or None for binary content."""
    if b"\x00" in data[:8000]:
        return None
    for encoding in ("utf-8", "utf-16"):
        try:
            return data.decode(encoding)
        except UnicodeDecodeError:
            continue
    return data.decode("latin-1")


def chunk_lines(path: str, text: str, method: str = "text") -> Extracted:
    out = Extracted()
    lines = text.splitlines()
    if not any(line.strip() for line in lines):
        out.skip(path, "The file is empty")
        return out
    if len(lines) > MAX_LINES_PER_FILE:
        out.skip(path, f"Only the first {MAX_LINES_PER_FILE} of {len(lines)} lines were read")
        lines = lines[:MAX_LINES_PER_FILE]
    for start in range(0, len(lines), LINES_PER_CHUNK):
        part = lines[start : start + LINES_PER_CHUNK]
        body = "\n".join(part)[:MAX_CHUNK_CHARS]
        if body.strip():
            out.chunks.append(Chunk(path, method, body, None, start + 1, start + len(part)))
    return out


def extract_pdf(path: str, data: bytes, ocr: Ocr) -> Extracted:
    out = Extracted()
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as e:  # noqa: BLE001 - PyMuPDF raises several types for bad files
        out.skip(path, f"The PDF couldn't be opened ({type(e).__name__})")
        return out
    with doc:
        if doc.needs_pass:
            out.skip(path, "The PDF is password-protected")
            return out
        pages = min(doc.page_count, MAX_PDF_PAGES)
        if doc.page_count > MAX_PDF_PAGES:
            out.skip(path, f"Only the first {MAX_PDF_PAGES} of {doc.page_count} pages were read")
        scanned = 0
        for i in range(pages):
            page = doc.load_page(i)
            text = page.get_text("text").strip()
            method = "pdf"
            if len(text) < 20:
                if ocr.available:
                    png = page.get_pixmap(dpi=200).tobytes("png")
                    try:
                        text = ocr.read(png, "png").strip()
                        method = "ocr"
                    except (RuntimeError, subprocess.TimeoutExpired):
                        text = ""
                if not text:
                    scanned += 1
                    continue
            out.chunks.append(Chunk(path, method, text[:MAX_CHUNK_CHARS], page=i + 1))
        if scanned:
            reason = "OCR isn't installed on this server" if not ocr.available else "no text found"
            out.skip(path, f"{scanned} page(s) look scanned and weren't read: {reason}")
    return out


def _xml_text(xml: bytes) -> str:
    root = ElementTree.fromstring(xml)  # noqa: S314 - entity expansion is off in ElementTree
    parts: list[str] = []
    for el in root.iter():
        tag = el.tag.rsplit("}", 1)[-1]
        if tag in {"t", "p", "span", "h"} and el.text:
            parts.append(el.text)
        if tag in {"p", "br", "tab", "h"}:
            parts.append("\n" if tag != "tab" else "\t")
    return re.sub(r"\n{3,}", "\n\n", "".join(parts)).strip()


def extract_office(path: str, data: bytes) -> Extracted:
    out = Extracted()
    ext = ext_of(path)
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        out.skip(path, "The file is damaged or isn't really an Office file")
        return out
    with zf:
        names = zf.namelist()
        if sum(i.file_size for i in zf.infolist()) > MAX_ZIP_TOTAL:
            out.skip(path, "The document expands to more than 30 MB")
            return out
        if ext == "docx":
            parts = [n for n in names if n == "word/document.xml"]
        elif ext == "pptx":
            parts = sorted(
                (n for n in names if re.fullmatch(r"ppt/slides/slide\d+\.xml", n)),
                key=lambda n: int(re.findall(r"\d+", n)[-1]),
            )
        elif ext == "xlsx":
            parts = [n for n in names if n == "xl/sharedStrings.xml"]
        else:
            parts = [n for n in names if n == "content.xml"]
        for n, part in enumerate(parts, start=1):
            try:
                text = _xml_text(zf.read(part))
            except ElementTree.ParseError:
                out.skip(path, f"Part {part} couldn't be read")
                continue
            if not text:
                continue
            if ext == "pptx":
                out.chunks.append(Chunk(path, "office", text[:MAX_CHUNK_CHARS], page=n))
            else:
                out.extend(chunk_lines(path, text, "office"))
        if not out.chunks and not out.skipped:
            out.skip(path, "No text was found in the document")
    return out


def extract_notebook(path: str, data: bytes) -> Extracted:
    try:
        nb = json.loads(data)
        cells = nb.get("cells", [])
    except (ValueError, AttributeError):
        out = Extracted()
        out.skip(path, "The notebook isn't valid JSON")
        return out
    lines: list[str] = []
    for c in cells:
        src = c.get("source", "")
        src = "".join(src) if isinstance(src, list) else str(src)
        marker = "# [code cell]" if c.get("cell_type") == "code" else "# [text cell]"
        lines.append(marker)
        lines.extend(src.splitlines())
    return chunk_lines(path, "\n".join(lines), "notebook")


def extract_image(path: str, data: bytes, ocr: Ocr) -> Extracted:
    out = Extracted()
    if not ocr.available:
        out.skip(path, "Images need OCR, which isn't installed on this server")
        return out
    try:
        text = ocr.read(data, ext_of(path) or "png").strip()
    except (RuntimeError, subprocess.TimeoutExpired) as e:
        out.skip(path, f"OCR failed: {e}")
        return out
    if len(text) < 10:
        out.skip(path, "No readable text in the image")
    else:
        out.chunks.append(Chunk(path, "ocr", text[:MAX_CHUNK_CHARS]))
    return out


def extract_zip(path: str, data: bytes, ocr: Ocr) -> Extracted:
    out = Extracted()
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        out.skip(path, "The archive is damaged")
        return out
    with zf:
        infos = [i for i in zf.infolist() if not i.is_dir()]
        if len(infos) > MAX_ZIP_ENTRIES:
            out.skip(
                path, f"Only the first {MAX_ZIP_ENTRIES} of {len(infos)} files were considered"
            )
            infos = infos[:MAX_ZIP_ENTRIES]
        total = 0
        for info in infos:
            name = info.filename.replace("\\", "/")
            inner = f"{path}/{name}"
            pure = PurePosixPath(name)
            if pure.is_absolute() or ".." in pure.parts:
                out.skip(inner, "Unsafe path inside the archive")
                continue
            if (info.external_attr >> 16) & 0o170000 == 0o120000:
                out.skip(inner, "Links inside archives aren't followed")
                continue
            if is_skipped_path(name):
                continue
            ext = ext_of(name)
            if ext not in TEXT_EXTENSIONS | {"pdf"} | OFFICE_EXTENSIONS:
                continue
            if info.compress_size and info.file_size / info.compress_size > MAX_ZIP_RATIO:
                out.skip(inner, "Compression ratio too high to be safe")
                continue
            total += info.file_size
            if total > MAX_ZIP_TOTAL:
                out.skip(path, "The archive expands to more than 30 MB; the rest was skipped")
                break
            out.extend(extract_bytes(inner, zf.read(info), ocr, nested=True))
    return out


def extract_bytes(path: str, data: bytes, ocr: Ocr, nested: bool = False) -> Extracted:
    ext = ext_of(path)
    if ext == "pdf":
        return extract_pdf(path, data, ocr)
    if ext in OFFICE_EXTENSIONS:
        return extract_office(path, data)
    if ext == "ipynb":
        return extract_notebook(path, data)
    if ext in IMAGE_EXTENSIONS:
        return extract_image(path, data, ocr)
    if ext == "zip":
        if nested:
            out = Extracted()
            out.skip(path, "Archives inside archives aren't opened")
            return out
        return extract_zip(path, data, ocr)
    if ext in {"doc", "ppt", "xls"}:
        out = Extracted()
        out.skip(path, "Old Office formats can't be read; save as .docx, .pptx or .xlsx")
        return out
    text = decode_text(data)
    if text is None:
        out = Extracted()
        out.skip(path, "The file looks binary, not text")
        return out
    return chunk_lines(path, text)
