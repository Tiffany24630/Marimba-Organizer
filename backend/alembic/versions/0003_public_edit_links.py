"""Allow public composition links to edit only their composition."""
from alembic import op
import sqlalchemy as sa

revision='0003_public_edit_links'
down_revision='0002_assignment_forms'
branch_labels=None
depends_on=None

def upgrade():
    op.add_column('public_composition_links',
                  sa.Column('access_mode',sa.String(length=10),
                            nullable=False,server_default='read'))

def downgrade():
    op.drop_column('public_composition_links','access_mode')
