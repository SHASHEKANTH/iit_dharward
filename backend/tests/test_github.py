"""Public GitHub repository reading, against a mock GitHub."""

import httpx
import pytest

from app.analysis import github
from app.analysis.github import RepositoryError, read_repository

SHA = "a" * 40


def fake_github(tree: list[dict], files: dict[str, bytes], private: bool = False):
    seen: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        seen.append(url)
        if url == "https://api.github.com/repos/asha/library":
            return httpx.Response(200, json={"private": private, "default_branch": "main"})
        if url.endswith("/commits/main"):
            return httpx.Response(200, json={"sha": SHA})
        if f"/git/trees/{SHA}" in url:
            return httpx.Response(200, json={"tree": tree, "truncated": False})
        prefix = f"https://raw.githubusercontent.com/asha/library/{SHA}/"
        if url.startswith(prefix) and url[len(prefix) :] in files:
            return httpx.Response(200, content=files[url[len(prefix) :]])
        return httpx.Response(404)

    return httpx.AsyncClient(transport=httpx.MockTransport(handler)), seen


def blob(path: str, size: int = 100) -> dict:
    return {"path": path, "type": "blob", "size": size}


@pytest.mark.anyio
async def test_reads_pinned_commit_and_skips_noise() -> None:
    tree = [
        blob("README.md"),
        blob("app/main.py"),
        blob("requirements.txt"),
        blob("node_modules/x/index.js"),
        blob("static/logo.png"),
        blob("data/huge.csv", 900_000),
        {"path": "app", "type": "tree"},
    ]
    files = {
        "README.md": b"# Library",
        "app/main.py": b"from flask import Flask\napp = Flask(__name__)",
        "requirements.txt": b"flask==3.0\n",
    }
    http, seen = fake_github(tree, files)
    snap = await read_repository(http, "https://github.com/asha/library")
    assert snap.commit_sha == SHA
    assert sorted(c.path for c in snap.extracted.chunks) == [
        "README.md",
        "app/main.py",
        "requirements.txt",
    ]
    assert snap.manifests == {"requirements.txt": "flask==3.0\n"}
    assert {"path": "data/huge.csv", "reason": "File larger than 200 KB"} in snap.extracted.skipped
    assert not any("node_modules" in u or "logo.png" in u for u in seen)
    assert all(SHA in u for u in seen if "raw.githubusercontent" in u)


@pytest.mark.anyio
async def test_file_count_is_limited() -> None:
    tree = [blob(f"src/m{i}.py") for i in range(60)]
    files = {f"src/m{i}.py": b"x = 1" for i in range(60)}
    http, _ = fake_github(tree, files)
    snap = await read_repository(http, "https://github.com/asha/library")
    assert snap.files_read == github.MAX_FILES
    assert any("most relevant" in s["reason"] for s in snap.extracted.skipped)


@pytest.mark.anyio
async def test_private_repositories_are_refused() -> None:
    http, _ = fake_github([], {}, private=True)
    with pytest.raises(RepositoryError, match="private"):
        await read_repository(http, "https://github.com/asha/library")


@pytest.mark.anyio
async def test_missing_repository_and_rate_limit() -> None:
    gone = httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(404)))
    with pytest.raises(RepositoryError, match="wasn't found"):
        await read_repository(gone, "https://github.com/asha/nothing")
    limited = httpx.AsyncClient(transport=httpx.MockTransport(lambda r: httpx.Response(403)))
    with pytest.raises(RepositoryError, match="rate limit"):
        await read_repository(limited, "https://github.com/asha/library")


@pytest.mark.parametrize(
    "url",
    [
        "https://gitlab.com/asha/library",
        "http://github.com/asha/library",
        "https://github.com/asha",
        "https://github.com/asha/library/tree/main",
        "https://github.com.evil.test/asha/library",
    ],
)
def test_only_plain_github_repository_urls(url: str) -> None:
    with pytest.raises(RepositoryError):
        github.parse(url)


def test_git_suffix_is_removed() -> None:
    assert github.parse("https://github.com/asha/library.git") == ("asha", "library")
