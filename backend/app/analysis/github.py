"""Reads a public GitHub repository at one pinned commit, within strict limits.

Uses only GitHub's documented REST API and raw file host. Private repositories,
other hosts and anything over the limits are reported as skipped, never guessed.
"""

import re
from dataclasses import dataclass
from typing import Any

import httpx

from app.analysis.extract import (
    TEXT_EXTENSIONS,
    Extracted,
    chunk_lines,
    decode_text,
    ext_of,
    is_skipped_path,
)

REPO_URL = re.compile(r"^https://github\.com/([A-Za-z0-9-]{1,39})/([A-Za-z0-9._-]{1,100})/?$")
MAX_FILES = 40
MAX_FILE_BYTES = 200 * 1024
MAX_TOTAL_BYTES = 800 * 1024
MANIFESTS = {
    "package.json",
    "requirements.txt",
    "pyproject.toml",
    "pom.xml",
    "build.gradle",
    "build.gradle.kts",
    "go.mod",
    "cargo.toml",
    "composer.json",
    "gemfile",
    "setup.py",
}


class RepositoryError(Exception):
    """The repository can't be read; the message is shown to the student."""


@dataclass
class Snapshot:
    url: str
    commit_sha: str
    extracted: Extracted
    files_read: int
    manifests: dict[str, str]
    tree_paths: list[str]


def parse(url: str) -> tuple[str, str]:
    m = REPO_URL.match(url.strip())
    if not m:
        raise RepositoryError(
            "Only public GitHub repositories (https://github.com/owner/name) can be read."
        )
    owner, name = m.group(1), m.group(2)
    return owner, name.removesuffix(".git")


def _priority(path: str, size: int) -> tuple[int, int]:
    base = path.rsplit("/", 1)[-1].lower()
    if base in MANIFESTS:
        return (0, size)
    if base.startswith("readme"):
        return (1, size)
    if ext_of(base) in {"md", "txt", "json", "yml", "yaml", "xml", "csv", "svg"}:
        return (4, size)
    if "test" in path.lower():
        return (3, -size)
    return (2, -size)


async def read_repository(http: httpx.AsyncClient, url: str, token: str = "") -> Snapshot:
    owner, name = parse(url)
    headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    api = f"https://api.github.com/repos/{owner}/{name}"

    async def get(path: str) -> Any:
        r = await http.get(api + path, headers=headers, timeout=20)
        if r.status_code == 404:
            raise RepositoryError("The repository wasn't found. It may be private or misspelt.")
        if r.status_code in (403, 429):
            raise RepositoryError("GitHub's rate limit was reached. The task will try again later.")
        if r.status_code >= 400:
            raise RepositoryError(f"GitHub returned HTTP {r.status_code}.")
        return r.json()

    repo = await get("")
    if repo.get("private"):
        raise RepositoryError("The repository is private, so it can't be read.")
    branch = repo.get("default_branch") or "main"
    commit = await get(f"/commits/{branch}")
    sha = commit.get("sha", "")
    if not re.fullmatch(r"[0-9a-f]{40}", sha):
        raise RepositoryError("The repository has no commits to read.")
    tree = await get(f"/git/trees/{sha}?recursive=1")

    out = Extracted()
    if tree.get("truncated"):
        out.skip(url, "The repository is very large; only part of its file list was available")
    blobs = [t for t in tree.get("tree", []) if t.get("type") == "blob"]
    paths = [str(b["path"]) for b in blobs]
    candidates = []
    for b in blobs:
        path, size = str(b["path"]), int(b.get("size", 0))
        if is_skipped_path(path) or ext_of(path) not in TEXT_EXTENSIONS | {""}:
            continue
        if ext_of(path) == "" and path.rsplit("/", 1)[-1].lower() not in MANIFESTS | {
            "dockerfile",
            "makefile",
        }:
            continue
        if size > MAX_FILE_BYTES:
            out.skip(path, "File larger than 200 KB")
            continue
        if path.endswith((".min.js", ".lock", "package-lock.json", "yarn.lock")):
            continue
        candidates.append((path, size))
    candidates.sort(key=lambda c: _priority(*c))
    if len(candidates) > MAX_FILES:
        out.skip(url, f"Read the {MAX_FILES} most relevant of {len(candidates)} text files")
        candidates = candidates[:MAX_FILES]

    total = 0
    read = 0
    manifests: dict[str, str] = {}
    for path, size in candidates:
        if total + size > MAX_TOTAL_BYTES:
            out.skip(path, "Skipped to stay within the 800 KB reading limit")
            continue
        raw_url = f"https://raw.githubusercontent.com/{owner}/{name}/{sha}/{path}"
        r = await http.get(raw_url, timeout=20)
        if r.status_code >= 400:
            out.skip(path, f"Couldn't be downloaded (HTTP {r.status_code})")
            continue
        text = decode_text(r.content[:MAX_FILE_BYTES])
        if text is None:
            out.skip(path, "Looks binary, not text")
            continue
        total += len(r.content)
        read += 1
        if path.rsplit("/", 1)[-1].lower() in MANIFESTS:
            manifests[path] = text[:20_000]
        out.extend(chunk_lines(path, text))
    return Snapshot(url, sha, out, read, manifests, paths)
