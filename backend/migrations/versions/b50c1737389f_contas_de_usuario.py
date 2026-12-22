"""contas de usuario

Revision ID: b50c1737389f
Revises: 57bf511bc20b
Create Date: 2026-12-21 21:49:36.340728

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'b50c1737389f'
down_revision = '57bf511bc20b'
branch_labels = None
depends_on = None


OWNED = ("folders", "nodes", "onedrive_account", "pending_changes", "photos")


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=80), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=False),
        sa.Column("session_version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("email", name="users_email_key"),
    )
    for table in OWNED:
        op.add_column(table, sa.Column("user_id", sa.Integer(), nullable=True))
    # Dados de antes das contas: vão para uma conta "Dono" sem senha válida (a senha é definida depois).
    op.execute("""
        INSERT INTO users (name, email, password_hash, created_at)
        SELECT 'Dono', 'dono@foto-keeper.local', '!', now()
        WHERE EXISTS (SELECT 1 FROM folders) OR EXISTS (SELECT 1 FROM photos) OR EXISTS (SELECT 1 FROM nodes)
           OR EXISTS (SELECT 1 FROM onedrive_account) OR EXISTS (SELECT 1 FROM pending_changes)
    """)
    for table in OWNED:
        op.execute(f"UPDATE {table} SET user_id = (SELECT min(id) FROM users)")
        op.alter_column(table, "user_id", nullable=False)
        op.create_foreign_key(f"{table}_user_id_fkey", table, "users", ["user_id"], ["id"], ondelete="CASCADE")
    for table in ("folders", "nodes", "pending_changes", "photos"):
        op.create_index(f"ix_{table}_user_id", table, ["user_id"])
    op.create_unique_constraint("onedrive_account_user_id_key", "onedrive_account", ["user_id"])
    op.drop_constraint("folders_onedrive_id_key", "folders", type_="unique")
    op.create_unique_constraint("folders_user_onedrive_key", "folders", ["user_id", "onedrive_id"])
    op.drop_constraint("photos_onedrive_item_id_key", "photos", type_="unique")
    op.create_unique_constraint("photos_user_item_key", "photos", ["user_id", "onedrive_item_id"])


def downgrade():
    op.drop_constraint("photos_user_item_key", "photos", type_="unique")
    op.create_unique_constraint("photos_onedrive_item_id_key", "photos", ["onedrive_item_id"])
    op.drop_constraint("folders_user_onedrive_key", "folders", type_="unique")
    op.create_unique_constraint("folders_onedrive_id_key", "folders", ["onedrive_id"])
    op.drop_constraint("onedrive_account_user_id_key", "onedrive_account", type_="unique")
    for table in ("folders", "nodes", "pending_changes", "photos"):
        op.drop_index(f"ix_{table}_user_id", table)
    for table in OWNED:
        op.drop_constraint(f"{table}_user_id_fkey", table, type_="foreignkey")
        op.drop_column(table, "user_id")
    op.drop_table("users")
