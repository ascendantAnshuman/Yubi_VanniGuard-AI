"""Application configuration via environment variables with safe defaults."""

from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


BASE_DIR = Path(__file__).resolve().parent.parent.parent


class Settings(BaseSettings):
    """Runtime settings loaded from environment or .env file."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "VaaniGuard AI"
    app_env: str = "development"
    host: str = "127.0.0.1"
    port: int = 8000

    database_url: str = f"sqlite:///{(BASE_DIR / 'data' / 'vaaniguard.db').as_posix()}"
    policy_file_path: str = str(BASE_DIR / "src" / "policies" / "policies_v1.yaml")

    worker_count: int = Field(default=4, ge=1, le=32)
    queue_max_size: int = Field(default=2000, ge=10, le=50000)
    max_payload_bytes: int = Field(default=2_097_152, ge=1024)
    max_messages_per_call: int = Field(default=500, ge=1, le=5000)
    retention_days: int = Field(default=90, ge=1, le=3650)

    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    gemini_timeout_seconds: float = Field(default=8.0, ge=1.0, le=60.0)
    gemini_max_retries: int = Field(default=1, ge=0, le=5)

    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8000,http://127.0.0.1:8000"
    )

    @property
    def cors_origin_list(self) -> List[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def gemini_configured(self) -> bool:
        key = (self.gemini_api_key or "").strip()
        return bool(key) and not key.startswith("your_")

    def public_summary(self) -> dict:
        """Return safe non-secret configuration metadata for the Settings UI."""
        return {
            "app_name": self.app_name,
            "app_env": self.app_env,
            "worker_count": self.worker_count,
            "queue_max_size": self.queue_max_size,
            "max_payload_bytes": self.max_payload_bytes,
            "max_messages_per_call": self.max_messages_per_call,
            "retention_days": self.retention_days,
            "gemini_configured": self.gemini_configured,
            "gemini_model": self.gemini_model,
            "policy_file_path": Path(self.policy_file_path).name,
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
