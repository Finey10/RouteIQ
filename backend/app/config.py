from functools import lru_cache
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    app_name: str = "Aegis API"
    app_version: str = "1.0.0"
    environment: str = "development"

    # Database: PostgreSQL recommended in production; defaults to local SQLite for zero-config MVP dev/test
    database_url: str = "sqlite:///./aegis.db"

    # JWT Security
    jwt_secret_key: str = "dev-only-change-in-production-aegis-secret-key"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 720

    # CORS
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173"

    # File uploads
    upload_dir: str = "./uploads"
    max_upload_size_mb: int = 8

    # AI Model Configuration (optional custom pothole-trained YOLOv8 weights)
    yolo_model_path: str = ""
    yolo_model_url: str = ""
    ai_confidence_threshold: float = 0.25

    # External Bot / Dashcam Webhook Secret (optional; if set, requires X-Webhook-Secret header)
    webhook_secret: str = ""

    # External OSM / OSRM endpoints
    osrm_base_url: str = "https://router.project-osrm.org"
    overpass_api_url: str = "https://overpass-api.de/api/interpreter"
    osm_user_agent: str = "Aegis-RoadSafetyPlatform/1.0"

    # Browserless managed browsers (Playwright workflows); token comes from BROWSERLESS_TOKEN
    browserless_token: str = ""
    browserless_base_url: str = "wss://production-sfo.browserless.io"

    # Demo mode
    demo_mode: bool = True

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def upload_path(self) -> Path:
        path = Path(self.upload_dir)
        path.mkdir(parents=True, exist_ok=True)
        return path


@lru_cache
def get_settings() -> Settings:
    return Settings()
