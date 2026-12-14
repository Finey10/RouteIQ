from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import get_settings
from .database import Base, SessionLocal, engine
from .routers import accident_zones, admin, agent, ai, auth, hazards, integrations, ngo, osm, routes
from .seed import (
    ensure_demo_notifications,
    ensure_partner_templates,
    initialize_agent_for_demo,
    seed_demo_data,
)

settings = get_settings()
FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    if settings.demo_mode:
        db = SessionLocal()
        try:
            seed_demo_data(db, force=False)
            ensure_partner_templates(db)
            ensure_demo_notifications(db)
            initialize_agent_for_demo(db)
        finally:
            db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="Aegis — AI-Powered Road Intelligence & Safety Navigation Platform API",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Ensure upload folder exists and mount it safely
upload_dir = settings.upload_path
app.mount("/uploads", StaticFiles(directory=str(upload_dir)), name="uploads")


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.app_version,
        "demo_mode": settings.demo_mode,
    }


app.include_router(auth.router, prefix="/api")
app.include_router(hazards.router, prefix="/api")
app.include_router(routes.router, prefix="/api")
app.include_router(ai.router, prefix="/api")
app.include_router(osm.router, prefix="/api")
app.include_router(accident_zones.router, prefix="/api")
app.include_router(ngo.router, prefix="/api")
app.include_router(admin.router, prefix="/api")
app.include_router(agent.router, prefix="/api")
app.include_router(integrations.router, prefix="/api")


# Single-service deployment: serve built React SPA if frontend/dist exists
if FRONTEND_DIST_DIR.exists() and (FRONTEND_DIST_DIR / "index.html").is_file():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="frontend-assets")

    dist_root = FRONTEND_DIST_DIR.resolve()

    @app.get("/", include_in_schema=False)
    def serve_spa_root():
        return FileResponse(str(dist_root / "index.html"))

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa_fallback(full_path: str):
        if (
            full_path == "api"
            or full_path.startswith("api/")
            or full_path == "uploads"
            or full_path.startswith("uploads/")
        ):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found")

        candidate = (dist_root / full_path).resolve()
        if candidate.is_file() and dist_root in candidate.parents:
            return FileResponse(str(candidate))

        return FileResponse(str(dist_root / "index.html"))
