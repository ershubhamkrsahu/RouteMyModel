from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    database_url: str = "postgresql+asyncpg://routemymodel:change_me_local_dev@localhost:5432/routemymodel"

    redis_url: str = "redis://127.0.0.1:6379/0"
    rate_limit_requests: int = 5
    rate_limit_window_seconds: int = 60

    s3_endpoint_url: str = "http://127.0.0.1:9000"
    s3_access_key: str = "minioadmin"
    s3_secret_key: str = "change_me_local_dev"
    s3_bucket: str = "routemymodel-artifacts"
    max_artifact_bytes: int = 512 * 1024 * 1024  # 512 MiB per-artifact dev cap

    session_secure: bool = True
    session_hours: int = 8
    cleanup_interval_seconds: int = 30
    allow_bootstrap: bool = False

    local_llm_base_url: str = "http://127.0.0.1:11434/v1"

    cors_origins: list[str] = ["http://127.0.0.1:3000", "http://localhost:3000"]

    model_config = SettingsConfigDict(env_file="../docker/.env", extra="ignore")

    kafka_bootstrap_servers: str = "127.0.0.1:19092"
    kafka_artifact_topic: str = "artifact.uploaded"


settings = Settings()
