"""FastAPI application entrypoint for VaaniGuard AI."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from src.api import (
    routes_audits,
    routes_benchmarks,
    routes_dashboard,
    routes_incidents,
    routes_invariants,
    routes_policies,
    routes_reports,
    routes_settings,
)
from src.core.config import get_settings
from src.database.session import init_engine
from src.processing.queue_manager import get_audit_manager

FRONTEND_DIST = Path(__file__).resolve().parent.parent / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_engine()
    manager = get_audit_manager()
    await manager.start()
    yield
    await manager.stop()


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="VaaniGuard AI — Enterprise Voice Agent Safety & Compliance Platform",
        version="1.0.0",
        description="Deterministic + FSM + Optional Semantic auditing framework for autonomous voice agents.",
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    app.include_router(routes_dashboard.router)
    app.include_router(routes_audits.router)
    app.include_router(routes_incidents.router)
    app.include_router(routes_policies.router)
    app.include_router(routes_invariants.router)
    app.include_router(routes_benchmarks.router)
    app.include_router(routes_reports.router)
    app.include_router(routes_settings.router)

    if FRONTEND_DIST.exists() and (FRONTEND_DIST / "index.html").exists():
        assets_dir = FRONTEND_DIST / "assets"
        if assets_dir.exists():
            app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

        @app.get("/{full_path:path}", include_in_schema=False)
        async def serve_spa(full_path: str):
            candidate = (FRONTEND_DIST / full_path).resolve()
            if full_path and candidate.is_file() and str(candidate).startswith(str(FRONTEND_DIST.resolve())):
                return FileResponse(str(candidate))
            return FileResponse(str(FRONTEND_DIST / "index.html"))

    return app


app = create_app()
