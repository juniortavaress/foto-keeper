"""hash do conteudo

Revision ID: a3d1f7c25e84
Revises: b50c1737389f
Create Date: 2026-12-30 10:00:00

"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = 'a3d1f7c25e84'
down_revision = 'b50c1737389f'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("photos", sa.Column("content_hash", sa.String(length=64), nullable=True))


def downgrade():
    op.drop_column("photos", "content_hash")
