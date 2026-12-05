from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    database_url: str = (
        "postgresql+asyncpg://routemymodel:change_me_local_dev@localhost:5432/routemymodel"
    )
    redis_url: str = "redis://127.0.0.1:6379/0"
    rate_limit_requests: int = 5
    rate_limit_window_seconds: int = 60

    model_config = SettingsConfigDict(
        env_file="../docker/.env",
        extra="ignore"
    )

settings = Settings()