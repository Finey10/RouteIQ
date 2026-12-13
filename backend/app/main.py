from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from .config import get_settings
from .database import Base, SessionLocal, engine
from .routers import accident_zones, admin, agent, ai, auth, hazards, ngo, osm, routes
from .seed import initialize_agent_for_demo, seed_demo_data

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    Base.metadata.create_all(bind=engine)
    if settings.demo_mode:
        db = SessionLocal()
        try:
            seed_demo_data(db, force=False)
            initialize_agent_for_demo(db)
        finally:
            db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="RouteIQ — AI-Powered Road Intelligence & Safety Navigation Platform API",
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
