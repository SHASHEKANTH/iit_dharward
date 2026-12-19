"""Background worker: `python -m app.tasks.worker` from the backend folder.

It claims one task at a time from the database queue and runs it:
* evidence_extract: download the project's files, read a public GitHub
  repository if one is linked, and save passages with exact locations.
* project_analysis: send those passages to the local AI model and save its
  validated, source-linked findings as provisional.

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

log = logging.getLogger("hi_skill.worker")

MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_CHUNKS = 400
HEARTBEAT_SECONDS = 60
AI_WAIT_SECONDS = 300
EXPIRY_SECONDS = 15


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
            {"p_worker": self.name, "p_types": ["evidence_extract", "project_analysis"]},
        )
        if not rows:
            return False
        task: dict[str, Any] = rows[0]
        handlers: dict[str, Callable[[dict[str, Any]], Awaitable[None]]] = {
            "evidence_extract": self.extract,
            "project_analysis": self.analyse,
        }
        handler = handlers[task["type"]]
        beat = asyncio.create_task(self._heartbeat(task["id"]))
        try:
            await handler(task)
        except ProviderUnavailable as e:
            await self._call(
                "worker_defer", task["id"], p_reason=_ai_wait(str(e)), p_seconds=AI_WAIT_SECONDS
            )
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
    return f"Waiting for the AI service: {reason} The analysis will start when it's available."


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
