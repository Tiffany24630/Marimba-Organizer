"""Add public assignment forms."""
from alembic import op
import sqlalchemy as sa

revision = '0002_assignment_forms'
down_revision = '0001_initial_schema'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.create_table(
        'assignment_forms',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('project_id', sa.Integer(), nullable=False),
        sa.Column('title', sa.String(length=200), nullable=False),
        sa.Column('description', sa.Text(), nullable=True),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('closes_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('generated_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.ForeignKeyConstraint(['project_id'], ['projects.id'], ondelete='CASCADE'),
        sa.UniqueConstraint('token_hash'),
    )
    op.create_index('ix_assignment_forms_project_id', 'assignment_forms', ['project_id'])
    op.create_index('ix_assignment_forms_token_hash', 'assignment_forms', ['token_hash'])
    op.create_index('ix_assignment_forms_closes_at', 'assignment_forms', ['closes_at'])
    op.create_table(
        'assignment_questions',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('form_id', sa.Integer(), nullable=False),
        sa.Column('order_index', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('piece_name', sa.String(length=200), nullable=False),
        sa.Column('options', sa.JSON(), nullable=False),
        sa.Column('required', sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.ForeignKeyConstraint(['form_id'], ['assignment_forms.id'], ondelete='CASCADE'),
    )
    op.create_index('ix_assignment_questions_form_id', 'assignment_questions', ['form_id'])
    op.create_table(
        'assignment_responses',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('form_id', sa.Integer(), nullable=False),
        sa.Column('respondent_name', sa.String(length=200), nullable=False),
        sa.Column('answers', sa.JSON(), nullable=False),
        sa.Column('submitted_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.text('CURRENT_TIMESTAMP')),
        sa.ForeignKeyConstraint(['form_id'], ['assignment_forms.id'], ondelete='CASCADE'),
    )
    op.create_index('ix_assignment_responses_form_id', 'assignment_responses', ['form_id'])
    op.create_index('ix_assignment_responses_submitted_at', 'assignment_responses', ['submitted_at'])

def downgrade() -> None:
    op.drop_table('assignment_responses')
    op.drop_table('assignment_questions')
    op.drop_table('assignment_forms')
