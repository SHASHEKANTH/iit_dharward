"""Facts about a project that code can establish without AI."""

import json
import re
from collections import Counter
from typing import Any

from app.analysis.extract import Chunk, ext_of

LANGUAGES = {
    "py": "Python",
    "ipynb": "Python",
    "js": "JavaScript",
    "jsx": "JavaScript",
    "ts": "TypeScript",
    "tsx": "TypeScript",
    "java": "Java",
    "c": "C",
    "h": "C",
    "cpp": "C++",
    "hpp": "C++",
    "cs": "C#",
    "go": "Go",
    "rs": "Rust",
    "rb": "Ruby",
    "php": "PHP",
    "kt": "Kotlin",
    "swift": "Swift",
    "sql": "SQL",
    "html": "HTML",
    "css": "CSS",
    "scss": "CSS",
    "sh": "Shell",
    "r": "R",
}


def _dependencies(manifests: dict[str, str]) -> list[str]:
    deps: set[str] = set()
    for path, text in manifests.items():
        base = path.rsplit("/", 1)[-1].lower()
        if base == "package.json":
            try:
                data = json.loads(text)
            except ValueError:
                continue
            for key in ("dependencies", "devDependencies"):
                if isinstance(data.get(key), dict):
                    deps.update(str(k) for k in data[key])
        elif base == "requirements.txt":
            for line in text.splitlines():
                m = re.match(r"\s*([A-Za-z0-9_.-]+)", line)
                if m and not line.strip().startswith("#"):
                    deps.add(m.group(1).lower())
        elif base == "pyproject.toml":
            deps.update(m.lower() for m in re.findall(r'^\s*"([A-Za-z0-9_.-]+)', text, re.M))
    return sorted(deps)[:80]


def compute(
    chunks: list[Chunk],
    manifests: dict[str, str],
    tree_paths: list[str],
    stated: list[str],
    library: dict[str, list[str]],
) -> dict[str, Any]:
    """`library` maps each skill name to its aliases, for exact name matching."""
    lines: Counter[str] = Counter()
    for c in chunks:
        lang = LANGUAGES.get(ext_of(c.path))
        if lang and c.line_start and c.line_end:
            lines[lang] += c.line_end - c.line_start + 1
    all_paths = tree_paths or sorted({c.path for c in chunks})
    tests = [
        p
        for p in all_paths
        if re.search(r"(^|/)(tests?|__tests__|spec)(/|$)|test_|_test\.|\.test\.|\.spec\.", p)
    ]
    deps = _dependencies(manifests)
    terms = {t.lower() for t in stated + deps + list(lines)}
    matched = sorted(
        name
        for name, aliases in library.items()
        if name.lower() in terms or any(a.lower() in terms for a in aliases)
    )
    return {
        "languages": dict(lines.most_common(8)),
        "files_seen": len(all_paths),
        "test_files": len(tests),
        "dependencies": deps[:30],
        "library_matches": matched,
    }
