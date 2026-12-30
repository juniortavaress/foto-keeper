"""repetidas mantidas

Revision ID: c92b6e0f41d7
Revises: a3d1f7c25e84
Create Date: 2026-12-30 11:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'c92b6e0f41d7'
down_revision = 'a3d1f7c25e84'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("photos", sa.Column("duplicate_ok", sa.Boolean(), server_default=sa.false(), nullable=False))


def downgrade():
    op.drop_column("photos", "duplicate_ok")
