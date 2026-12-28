"""add roles and app users

Revision ID: 0002
Revises: 0001
"""
from alembic import op
import sqlalchemy as sa


revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def _table_exists(table_name: str) -> bool:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return inspector.has_table(table_name)


def upgrade() -> None:
    if not _table_exists("roles"):
        op.create_table(
            "roles",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("name", sa.String(length=128), nullable=False),
            sa.Column("description", sa.String(length=255), nullable=True),
            sa.Column("permissions", sa.Text(), nullable=False),
            sa.Column("is_system", sa.Boolean(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("name"),
        )
        op.create_index("ix_roles_name", "roles", ["name"], unique=True)

    if not _table_exists("app_users"):
        op.create_table(
            "app_users",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("full_name", sa.String(length=128), nullable=False),
            sa.Column("email", sa.String(length=255), nullable=False),
            sa.Column("username", sa.String(length=64), nullable=True),
            sa.Column("password_hash", sa.Text(), nullable=True),
            sa.Column("role_id", sa.Integer(), nullable=True),
            sa.Column("active", sa.Boolean(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
            sa.ForeignKeyConstraint(["role_id"], ["roles.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("email"),
            sa.UniqueConstraint("username"),
        )
        op.create_index("ix_app_users_email", "app_users", ["email"], unique=True)
        op.create_index("ix_app_users_username", "app_users", ["username"], unique=True)
        op.create_index("ix_app_users_role_id", "app_users", ["role_id"], unique=False)


def downgrade() -> None:
    if _table_exists("app_users"):
        op.drop_index("ix_app_users_role_id", table_name="app_users")
        op.drop_index("ix_app_users_username", table_name="app_users")
        op.drop_index("ix_app_users_email", table_name="app_users")
        op.drop_table("app_users")
    if _table_exists("roles"):
        op.drop_index("ix_roles_name", table_name="roles")
        op.drop_table("roles")
