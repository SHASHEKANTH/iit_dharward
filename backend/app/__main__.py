"""Start the API server: `python -m app`.

Reads HOST and PORT from the environment or backend/.env. PORT falls back to
8000, so hosting platforms that set PORT need no extra arguments.
"""

import uvicorn

from app.core.config import get_settings


def main() -> None:
    settings = get_settings()
    uvicorn.run("app.main:app", host=settings.host, port=settings.port)


if __name__ == "__main__":
    main()
