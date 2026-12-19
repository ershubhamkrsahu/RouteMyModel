"""Add connection sessions, key metadata and recoverable model lifecycle.

Existing artifacts keep their legacy prefixes. No storage objects are changed.
"""

from alembic import op
import sqlalchemy as sa

revision = "a19_platform_lifecycle"
down_revision = "563da1ba417e"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "api_keys",
        sa.Column("name", sa.String(80), nullable=False, server_default="API key"),
    )
    op.add_column(
        "api_keys", sa.Column("suffix", sa.String(8), nullable=False, server_default="")
    )
    op.add_column("api_keys", sa.Column("last_used_at", sa.DateTime(timezone=True)))
    op.add_column("api_keys", sa.Column("expires_at", sa.DateTime(timezone=True)))
    op.create_table(
        "browser_connections",
        sa.Column("id", sa.String(64), primary_key=True),
        sa.Column("session_hash", sa.String(64), nullable=False),
        sa.Column(
            "key_id",
            sa.String(64),
            sa.ForeignKey("api_keys.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_browser_connections_session_hash", "browser_connections", ["session_hash"]
    )
    op.add_column(
        "registered_models",
        sa.Column("generation", sa.String(32), nullable=False, server_default=""),
    )
    op.add_column(
        "registered_models",
        sa.Column("status", sa.String(24), nullable=False, server_default="active"),
    )
    op.add_column("registered_models", sa.Column("cleanup_error", sa.String(500)))
    op.add_column(
        "registered_models",
        sa.Column("cleanup_attempts", sa.Integer, nullable=False, server_default="0"),
    )


def downgrade():
    for col in ("cleanup_attempts", "cleanup_error", "status", "generation"):
        op.drop_column("registered_models", col)
    op.drop_table("browser_connections")
    for col in ("expires_at", "last_used_at", "suffix", "name"):
        op.drop_column("api_keys", col)
