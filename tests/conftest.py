"""Shared pytest fixtures with isolated temporary SQLite databases."""

from __future__ import annotations

import os
from functools import partial
from pathlib import Path

import anyio
import httpx
import pytest

from src.core.config import get_settings
from src.database.session import init_engine
from src.main import create_app


class _ASGISyncClient:
    """Sync wrapper around httpx.AsyncClient + ASGITransport compatible with httpx 0.28+ and Starlette 0.36."""

    def __init__(self, app, portal):
        self._portal = portal
        self._client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
        )

    def get(self, url: str, **kwargs) -> httpx.Response:
        return self._portal.call(partial(self._client.get, url, **kwargs))

    def post(self, url: str, **kwargs) -> httpx.Response:
        return self._portal.call(partial(self._client.post, url, **kwargs))

    def patch(self, url: str, **kwargs) -> httpx.Response:
        return self._portal.call(partial(self._client.patch, url, **kwargs))

    def close(self) -> None:
        self._portal.call(self._client.aclose)


@pytest.fixture()
def isolated_client(tmp_path: Path):
    """Provide a synchronous ASGI test client backed by an isolated temporary SQLite DB."""
    db_file = tmp_path / "test_vaaniguard.db"
    os.environ["DATABASE_URL"] = f"sqlite:///{db_file.as_posix()}"
    os.environ["GEMINI_API_KEY"] = ""
    get_settings.cache_clear()
    init_engine(os.environ["DATABASE_URL"])

    import src.processing.queue_manager as qm
    qm._manager = None

    app = create_app()
    with anyio.from_thread.start_blocking_portal() as portal:
        lifespan_cm = app.router.lifespan_context(app)
        portal.call(lifespan_cm.__aenter__)
        client = _ASGISyncClient(app, portal)
        try:
            yield client
        finally:
            client.close()
            portal.call(lifespan_cm.__aexit__, None, None, None)

    get_settings.cache_clear()
    qm._manager = None
