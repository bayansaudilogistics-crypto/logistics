"""mark the developer account as protected

Revision ID: 0003
Revises: 0002
"""
from alembic import op
import sqlalchemy as sa


revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "app_users",
        sa.Column("is_developer", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    users = sa.table(
        "app_users",
        sa.column("username", sa.String()),
        sa.column("is_developer", sa.Boolean()),
    )
    op.execute(
        users.update()
        .where(sa.func.lower(users.c.username) == "developer")
        .values(is_developer=True)
    )


def downgrade() -> None:
    with op.batch_alter_table("app_users") as batch_op:
        batch_op.drop_column("is_developer")
