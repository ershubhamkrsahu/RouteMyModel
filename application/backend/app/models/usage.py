from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base

class InferenceLog(Base):
    __tablename__ = "inference_logs"

    id: Mapped[str] = mapped_column(
        String(64), primary_key=True
    )
    
    workspace_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("workspaces.id", ondelete="CASCADE"), index=True, nullable=False
    )

    model_id: Mapped[str] = mapped_column(
        String(128), index=True, nullable=False
    )
    
    provider: Mapped[str] = mapped_column(
        String(64), nullable=False
    )

    stream: Mapped[bool] = mapped_column(
        Boolean, nullable=False
    )

    status_code: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    latency_ms: Mapped[int] = mapped_column(
        Integer, nullable=False
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    