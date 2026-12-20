"""Background worker: `python -m app.tasks.worker` from the backend folder.

It claims one task at a time from the database queue and runs it:
* evidence_extract: download the project's files, read a public GitHub
  repository if one is linked, and save passages with exact locations.
* project_analysis: send those passages to the local AI model and save its
  validated, source-linked findings as provisional.
* material_extract: read a student's study material page by page, and save
  its text, topics and (for previous papers) numbered questions. No AI.
* item_generation: draft a student's practice test from their own materials
  with the local AI model. Every question must quote its source passage.

Every few seconds it also submits assessment attempts whose time ran out while
the student was offline. (Attempts are also closed whenever the student's
browser asks for them, so this is the backstop, not the only check.)

If the AI service is down, analysis tasks wait without using up an attempt.
The worker uses the secret key, so it runs only on the server, never in a browser.
"""

import asyncio
import logging
import socket
from collections.abc import Awaitable, Callable
from typing import Any

import httpx

from app.ai.factory import code_provider
from app.ai.provider import AIProvider, InvalidOutput, ProviderUnavailable
from app.analysis import project_ai, signals
from app.analysis.extract import Chunk, Extracted, Ocr, extract_bytes
from app.analysis.github import RepositoryError, read_repository
from app.core.config import Settings, get_settings
from app.core.supabase import Supabase, SupabaseError
from app.materials import questions as question_ai
from app.materials import read as materials

log = logging.getLogger("hi_skill.worker")

MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_CHUNKS = 400
HEARTBEAT_SECONDS = 60
AI_WAIT_SECONDS = 300
EXPIRY_SECONDS = 15
TASK_TYPES = ["evidence_extract", "project_analysis", "material_extract", "item_generation"]


class Unreadable(Exception):
    """The file can't be read, so retrying won't help. The message is shown to the student."""


class Worker:
    def __init__(
        self,
        db: Supabase,
        ai: AIProvider,
        http: httpx.AsyncClient,
        settings: Settings,
        ocr: Ocr | None = None,
        name: str | None = None,
    ) -> None:
        self.db = db
        self.ai = ai
        self.http = http
        self.settings = settings
        self.ocr = ocr or Ocr(settings.tesseract_cmd, settings.ocr_languages)
        self.name = name or f"{socket.gethostname()}-worker"

    async def run_once(self) -> bool:
        """Claims and runs one task. Returns False when the queue is empty."""
        rows = await self.db.service_rpc(
            "worker_claim",
            {"p_worker": self.name, "p_types": TASK_TYPES},
        )
        if not rows:
            return False
        task: dict[str, Any] = rows[0]
        handlers: dict[str, Callable[[dict[str, Any]], Awaitable[None]]] = {
            "evidence_extract": self.extract,
            "project_analysis": self.analyse,
            "material_extract": self.extract_material,
            "item_generation": self.generate_test,
        }
        handler = handlers[task["type"]]
        beat = asyncio.create_task(self._heartbeat(task["id"]))
        try:
            await handler(task)
        except ProviderUnavailable as e:
            await self._call(
                "worker_defer", task["id"], p_reason=_ai_wait(str(e)), p_seconds=AI_WAIT_SECONDS
            )
        except Unreadable as e:
            await self._call("worker_fail", task["id"], p_error=str(e), p_retryable=False)
        except InvalidOutput as e:
            log.warning("Task %s: AI output rejected: %s", task["id"], e)
            await self._call(
                "worker_fail",
                task["id"],
                p_error="The AI's answer didn't pass HI Skill's checks, so nothing was saved. "
                "You can request the analysis again later.",
                p_retryable=False,
            )
        except Exception as e:  # noqa: BLE001 - any other failure is recorded and retried
            log.exception("Task %s failed", task["id"])
            await self._call("worker_fail", task["id"], p_error=_safe_error(e), p_retryable=True)
        finally:
            beat.cancel()
        return True

    async def expire_attempts(self) -> int:
        """Submits timed-out attempts using the server's clock. Returns how many."""
        count = await self.db.service_rpc("worker_expire_attempts", {})
        return int(count or 0)

    async def _call(self, fn: str, task_id: str, **args: Any) -> Any:
        return await self.db.service_rpc(fn, {"p_task": task_id, **args})

    async def _progress(
        self, task_id: str, stage: str, percent: int, message: str | None = None
    ) -> None:
        await self._call(
            "worker_progress", task_id, p_stage=stage, p_progress=percent, p_message=message
        )

    async def _heartbeat(self, task_id: str) -> None:
        while True:
            await asyncio.sleep(HEARTBEAT_SECONDS)
            try:
                await self.db.service_rpc("worker_heartbeat", {"p_task": task_id})
            except SupabaseError:
                return

    # --- evidence_extract -----------------------------------------------------

    async def extract(self, task: dict[str, Any]) -> None:
        project_id = task["subject_id"]
        project = await self._project(project_id)
        files = await self.db.service_select(
            "project_files",
            {
                "project_id": f"eq.{project_id}",
                "select": "id,file_name,storage_key,bytes,is_contribution",
                "order": "created_at",
            },
        )
        await self._progress(
            task["id"], "reading_files", 10, f"Reading {len(files)} uploaded file(s)"
        )
        out: list[dict[str, Any]] = []
        skipped: list[dict[str, str]] = []
        all_chunks: list[Chunk] = []
        files_read = 0
        for f in files:
            if int(f.get("bytes") or 0) > MAX_FILE_BYTES:
                skipped.append({"path": f["file_name"], "reason": "Larger than 25 MB"})
                continue
            try:
                data = await self.db.service_download(
                    "project-files", f["storage_key"], MAX_FILE_BYTES
                )
            except SupabaseError as e:
                skipped.append(
                    {"path": f["file_name"], "reason": f"Couldn't be downloaded ({e.status})"}
                )
                continue
            result = await asyncio.to_thread(extract_bytes, f["file_name"], data, self.ocr)
            skipped.extend(result.skipped)
            if result.chunks:
                files_read += 1
            all_chunks.extend(result.chunks)
            out.extend(_chunk_rows(result, "file", f["id"], bool(f["is_contribution"])))

        repo_url = project.get("repository_url")
        commit_sha = None
        manifests: dict[str, str] = {}
        tree: list[str] = []
        if repo_url:
            await self._progress(
                task["id"], "reading_repository", 50, "Reading the linked GitHub repository"
            )
            try:
                snap = await read_repository(
                    self.http, repo_url, self.settings.github_token.get_secret_value()
                )
            except RepositoryError as e:
                skipped.append({"path": repo_url, "reason": str(e)})
            except httpx.HTTPError:
                skipped.append({"path": repo_url, "reason": "GitHub couldn't be reached"})
            else:
                commit_sha = snap.commit_sha
                manifests, tree = snap.manifests, snap.tree_paths
                files_read += snap.files_read
                skipped.extend(snap.extracted.skipped)
                all_chunks.extend(snap.extracted.chunks)
                # Repository code counts as the student's own work only if they say so;
                # the stated contribution is kept as context for the AI.
                out.extend(_chunk_rows(snap.extracted, "repository", None, True, commit_sha))

        if len(out) > MAX_CHUNKS:
            skipped.append(
                {"path": "(project)", "reason": f"Only the first {MAX_CHUNKS} passages were kept"}
            )
            out = out[:MAX_CHUNKS]

        library = await self._skill_library()
        facts = signals.compute(
            all_chunks, manifests, tree, project.get("technologies") or [], library
        )
        await self._progress(task["id"], "saving", 90)
        await self._call(
            "worker_complete_extraction",
            task["id"],
            p_result={
                "files_read": files_read,
                "repository_url": repo_url,
                "commit_sha": commit_sha,
                "skipped": skipped[:200],
                "signals": facts,
                "chunks": out,
                "meta": {"ocr": self.ocr.available},
            },
        )

    # --- project_analysis -----------------------------------------------------

    async def analyse(self, task: dict[str, Any]) -> None:
        status = await self.ai.status()
        if not status.available:
            raise ProviderUnavailable(status.reason)
        project_id = task["subject_id"]
        project = await self._project(project_id)
        links = await self.db.service_select(
            "project_skills",
            {"project_id": f"eq.{project_id}", "select": "skill_id,skills(name)"},
        )
        skill_ids = {row["skills"]["name"]: row["skill_id"] for row in links if row.get("skills")}
        rows = await self.db.service_select(
            "evidence_chunks",
            {
                "project_id": f"eq.{project_id}",
                "select": "id,path,page,line_start,line_end,is_contribution,content",
                "order": "path,page,line_start",
                "limit": str(MAX_CHUNKS),
            },
        )
        extraction = await self.db.service_select(
            "project_extractions", {"project_id": f"eq.{project_id}", "select": "signals"}
        )
        passages = [
            project_ai.Passage(
                chunk_id=r["id"],
                path=r["path"],
                location=_location(r),
                own_work=bool(r["is_contribution"]),
                content=r["content"],
            )
            for r in rows
        ]
        prompt, used = project_ai.build_prompt(
            title=project["title"],
            problem=project.get("problem"),
            contribution=project.get("personal_contribution"),
            team_size=project.get("team_size"),
            stated_technologies=project.get("technologies") or [],
            skills=sorted(skill_ids),
            passages=passages,
            signals=extraction[0]["signals"] if extraction else {},
        )
        await self._progress(
            task["id"], "analysing", 30, f"Sending {len(used)} passages to the local AI model"
        )
        result = await project_ai.analyse(self.ai, prompt, used, sorted(skill_ids))
        payload = project_ai.to_payload(result, used, skill_ids)
        payload["model_ref"]["digest"] = payload["model_ref"].get("digest") or status.digest
        await self._progress(task["id"], "saving", 90)
        await self._call("worker_complete_analysis", task["id"], p_result=payload)

    # --- material_extract -----------------------------------------------------

    async def extract_material(self, task: dict[str, Any]) -> None:
        rows = await self.db.service_select(
            "study_materials",
            {"id": f"eq.{task['subject_id']}", "select": "id,kind,file_name,storage_key,bytes"},
        )
        if not rows:
            raise Unreadable("The material was deleted before it could be read.")
        m = rows[0]
        if int(m["bytes"]) > MAX_FILE_BYTES:
            raise Unreadable("The file is larger than 25 MB.")
        await self._progress(task["id"], "reading_file", 10, f"Reading {m['file_name']}")
        try:
            data = await self.db.service_download(
                "study-materials", m["storage_key"], MAX_FILE_BYTES
            )
        except SupabaseError as e:
            if e.status in (400, 404):
                raise Unreadable(
                    "The uploaded file wasn't found in storage. "
                    "Delete this material and upload it again."
                ) from e
            raise
        text = await asyncio.to_thread(materials.read_material, m["file_name"], data, self.ocr)
        if not text.chunks and not text.pages_needing_ocr:
            reason = "; ".join(text.skipped[:3]) or "the file is empty"
            raise Unreadable(f"No text could be read: {reason}.")
        await self._progress(task["id"], "finding_topics", 60)
        if len(text.chunks) > materials.MAX_CHUNKS:
            text.skipped.append(f"Only the first {materials.MAX_CHUNKS} passages were kept")
            text.chunks = text.chunks[: materials.MAX_CHUNKS]
        library = await self._skill_library()
        share = materials.languages(text.chunks)
        questions = materials.find_questions(text.chunks) if m["kind"] == "previous_paper" else []
        await self._progress(task["id"], "saving", 90)
        await self._call(
            "worker_complete_material",
            task["id"],
            p_result={
                "pages_total": text.pages_total,
                "pages_read": text.pages_read,
                "pages_needing_ocr": text.pages_needing_ocr,
                "languages": share,
                "needs_review": share.get("kannada", 0) + share.get("devanagari", 0)
                >= materials.REVIEW_SHARE,
                "ocr_available": self.ocr.available,
                "topics": materials.find_topics(text.chunks, library),
                "skipped": text.skipped[:50],
                "questions": questions,
                "chunks": [
                    {
                        "page": c.page,
                        "line_start": c.line_start,
                        "line_end": c.line_end,
                        "method": c.method,
                        "content": c.content,
                    }
                    for c in text.chunks
                ],
            },
        )

    # --- item_generation ------------------------------------------------------

    async def generate_test(self, task: dict[str, Any]) -> None:
        status = await self.ai.status()
        if not status.available:
            raise ProviderUnavailable(status.reason)
        rows = await self.db.service_select(
            "practice_tests",
            {
                "id": f"eq.{task['subject_id']}",
                "select": "id,student_id,material_ids,topics,skill_ids,question_types,difficulty,"
                "question_count,language,use_exam_questions",
            },
        )
        if not rows:
            raise Unreadable("The practice test was deleted before its questions were written.")
        test = rows[0]
        ids = ",".join(test["material_ids"])
        titles = {
            m["id"]: m["title"]
            for m in await self.db.service_select(
                "study_materials", {"id": f"in.({ids})", "select": "id,title"}
            )
        }
        chunks = await self.db.service_select(
            "material_chunks",
            {
                "material_id": f"in.({ids})",
                "select": "id,material_id,page,line_start,line_end,content",
                "order": "material_id,page,line_start",
                "limit": "1000",
            },
        )
        if not chunks:
            raise Unreadable("The chosen materials have no readable text to write questions from.")
        exams: list[question_ai.ExamQuestion] = []
        if test["use_exam_questions"]:
            exams = [
                question_ai.ExamQuestion(e["id"], e["number"], e.get("page"), e["text"])
                for e in await self.db.service_select(
                    "material_questions",
                    {
                        "material_id": f"in.({ids})",
                        "select": "id,number,page,text",
                        "order": "material_id,position",
                        "limit": str(question_ai.MAX_EXAM_QUESTIONS),
                    },
                )
            ]
        skills = await self.db.service_select(
            "skills", {"id": f"in.({','.join(test['skill_ids'])})", "select": "id,name"}
        )
        earlier = await self.db.service_select(
            "questions",
            {"owner_id": f"eq.{test['student_id']}", "select": "prompt", "limit": "500"},
        )
        spec = question_ai.TestSpec(
            count=int(test["question_count"]),
            types=list(test["question_types"]),
            difficulty=test["difficulty"],
            language=test["language"],
            topics=list(test["topics"]),
            skills={s["name"]: s["id"] for s in skills},
        )
        passages = [
            question_ai.Passage(
                chunk_id=c["id"],
                material_title=titles.get(c["material_id"], "Material"),
                location=_location(c),
                content=c["content"],
            )
            for c in chunks
        ]
        await self._progress(
            task["id"],
            "writing_questions",
            10,
            f"Writing {spec.count} questions from {len(passages)} passages",
        )

        async def progress(done: int) -> None:
            percent = 10 + int(80 * done / spec.count)
            await self._progress(task["id"], "writing_questions", percent)

        result = await question_ai.generate_questions(
            self.ai, spec, passages, exams, [e["prompt"] for e in earlier], progress
        )
        result.model_ref["digest"] = result.model_ref.get("digest") or status.digest
        await self._progress(task["id"], "saving", 95)
        await self._call(
            "worker_complete_practice_test",
            task["id"],
            p_result={
                "questions": result.questions,
                "notes": result.notes,
                "model_ref": result.model_ref,
            },
        )

    # --- shared -----------------------------------------------------------------

    async def _project(self, project_id: str) -> dict[str, Any]:
        rows = await self.db.service_select(
            "projects",
            {
                "id": f"eq.{project_id}",
                "select": "id,title,problem,personal_contribution,team_size,"
                "repository_url,technologies,status",
            },
        )
        if not rows:
            raise LookupError("The project no longer exists")
        return rows[0]

    async def _skill_library(self) -> dict[str, list[str]]:
        rows = await self.db.service_select(
            "skills", {"status": "eq.active", "select": "name,skill_aliases(alias)"}
        )
        return {r["name"]: [a["alias"] for a in r.get("skill_aliases") or []] for r in rows}


def _chunk_rows(
    result: Extracted,
    kind: str,
    file_id: str | None,
    own: bool,
    commit_sha: str | None = None,
) -> list[dict[str, Any]]:
    return [
        {
            "file_id": file_id,
            "source_kind": kind,
            "path": c.path[:500],
            "commit_sha": commit_sha,
            "page": c.page,
            "line_start": c.line_start,
            "line_end": c.line_end,
            "method": c.method,
            "content": c.content,
            "is_contribution": own,
        }
        for c in result.chunks
    ]


def _location(row: dict[str, Any]) -> str:
    if row.get("page"):
        return f"page {row['page']}"
    if row.get("line_start"):
        return f"lines {row['line_start']}-{row['line_end']}"
    return "whole file"


def _ai_wait(reason: str) -> str:
    return f"Waiting for the AI service: {reason} It starts automatically when it's available."


def _safe_error(e: Exception) -> str:
    if isinstance(e, SupabaseError):
        return f"A database call failed (HTTP {e.status}). It will be retried."
    if isinstance(e, LookupError):
        return str(e)
    return f"An unexpected error occurred ({type(e).__name__}). It will be retried."


async def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    settings = get_settings()
    if not settings.supabase_secret_key.get_secret_value():
        raise SystemExit("SUPABASE_SECRET_KEY is empty in backend/.env, so the worker can't start.")
    async with (
        httpx.AsyncClient(timeout=30) as http,
        httpx.AsyncClient(timeout=settings.ollama_timeout_seconds) as ai_http,
    ):
        worker = Worker(Supabase(settings, http), code_provider(settings, ai_http), http, settings)
        status = await worker.ai.status()
        log.info(
            "Worker %s started. AI: %s. OCR: %s.",
            worker.name,
            "ready" if status.available else status.reason,
            "ready" if worker.ocr.available else "not installed",
        )
        loop = asyncio.get_running_loop()
        next_expiry = 0.0
        while True:
            busy = False
            try:
                if loop.time() >= next_expiry:
                    next_expiry = loop.time() + EXPIRY_SECONDS
                    if closed := await worker.expire_attempts():
                        log.info("Submitted %s timed-out attempt(s)", closed)
                busy = await worker.run_once()
            except (SupabaseError, httpx.HTTPError) as e:
                log.warning("Queue unavailable: %s", e)
            if not busy:
                await asyncio.sleep(settings.worker_poll_seconds)


if __name__ == "__main__":
    asyncio.run(main())
