"""Add RouteIQ Hazard Intelligence Agent tables

Revision ID: 9c4a7b2e1f10
Revises: e595b21e16a1
Create Date: 2026-12-13 22:30:00.000000
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "9c4a7b2e1f10"
down_revision: Union[str, None] = "e595b21e16a1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("agent_runs"):
        op.create_table(
            "agent_runs",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("hazard_id", sa.Integer(), nullable=True),
            sa.Column("trigger_type", sa.String(length=50), nullable=False),
            sa.Column("status", sa.String(length=40), nullable=False),
            sa.Column("final_action_recommended", sa.String(length=60), nullable=True),
            sa.Column("decision_summary", sa.Text(), nullable=False),
            sa.Column("rules_triggered", sa.JSON(), nullable=True),
            sa.Column("context_snapshot", sa.JSON(), nullable=True),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["hazard_id"], ["hazard_reports.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(op.f("ix_agent_runs_hazard_id"), "agent_runs", ["hazard_id"], unique=False)
        op.create_index(op.f("ix_agent_runs_id"), "agent_runs", ["id"], unique=False)
        op.create_index(op.f("ix_agent_runs_started_at"), "agent_runs", ["started_at"], unique=False)
        op.create_index(op.f("ix_agent_runs_status"), "agent_runs", ["status"], unique=False)
        op.create_index(op.f("ix_agent_runs_trigger_type"), "agent_runs", ["trigger_type"], unique=False)

    if not inspector.has_table("agent_activity_logs"):
        op.create_table(
            "agent_activity_logs",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("run_id", sa.Integer(), nullable=False),
            sa.Column("hazard_id", sa.Integer(), nullable=True),
            sa.Column("step_order", sa.Integer(), nullable=False),
            sa.Column("stage", sa.String(length=60), nullable=False),
            sa.Column("stage_label", sa.String(length=120), nullable=False),
            sa.Column("step_status", sa.String(length=30), nullable=False),
            sa.Column("tool_name", sa.String(length=80), nullable=True),
            sa.Column("tool_input", sa.JSON(), nullable=True),
            sa.Column("tool_output", sa.JSON(), nullable=True),
            sa.Column("decision_reason", sa.Text(), nullable=False),
            sa.Column("duration_ms", sa.Float(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["hazard_id"], ["hazard_reports.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["run_id"], ["agent_runs.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(op.f("ix_agent_activity_logs_created_at"), "agent_activity_logs", ["created_at"], unique=False)
        op.create_index(op.f("ix_agent_activity_logs_hazard_id"), "agent_activity_logs", ["hazard_id"], unique=False)
        op.create_index(op.f("ix_agent_activity_logs_id"), "agent_activity_logs", ["id"], unique=False)
        op.create_index(op.f("ix_agent_activity_logs_run_id"), "agent_activity_logs", ["run_id"], unique=False)
        op.create_index(op.f("ix_agent_activity_logs_stage"), "agent_activity_logs", ["stage"], unique=False)
        op.create_index(op.f("ix_agent_activity_logs_step_status"), "agent_activity_logs", ["step_status"], unique=False)
        op.create_index(op.f("ix_agent_activity_logs_tool_name"), "agent_activity_logs", ["tool_name"], unique=False)

    if not inspector.has_table("agent_recommendations"):
        op.create_table(
            "agent_recommendations",
            sa.Column("id", sa.Integer(), nullable=False),
            sa.Column("run_id", sa.Integer(), nullable=False),
            sa.Column("hazard_id", sa.Integer(), nullable=False),
            sa.Column("recommendation_type", sa.String(length=60), nullable=False),
            sa.Column("title", sa.String(length=200), nullable=False),
            sa.Column("rationale", sa.Text(), nullable=False),
            sa.Column("confidence", sa.Float(), nullable=False),
            sa.Column("priority", sa.String(length=20), nullable=False),
            sa.Column("recommended_volunteer_id", sa.Integer(), nullable=True),
            sa.Column("recommended_ngo_id", sa.Integer(), nullable=True),
            sa.Column("duplicate_of_hazard_id", sa.Integer(), nullable=True),
            sa.Column("suggested_severity", sa.String(length=20), nullable=True),
            sa.Column("suggested_repair_status", sa.String(length=40), nullable=True),
            sa.Column("prepared_payload", sa.JSON(), nullable=True),
            sa.Column("rules_applied", sa.JSON(), nullable=True),
            sa.Column("requires_human_approval", sa.Boolean(), nullable=False),
            sa.Column("status", sa.String(length=30), nullable=False),
            sa.Column("decided_by", sa.Integer(), nullable=True),
            sa.Column("decision_notes", sa.Text(), nullable=False),
            sa.Column("decided_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("is_overdue_flag", sa.Boolean(), nullable=False),
            sa.Column("sla_hours", sa.Integer(), nullable=True),
            sa.Column("age_hours", sa.Float(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["decided_by"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["duplicate_of_hazard_id"], ["hazard_reports.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["hazard_id"], ["hazard_reports.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["recommended_ngo_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["recommended_volunteer_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["run_id"], ["agent_runs.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(op.f("ix_agent_recommendations_created_at"), "agent_recommendations", ["created_at"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_hazard_id"), "agent_recommendations", ["hazard_id"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_id"), "agent_recommendations", ["id"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_is_overdue_flag"), "agent_recommendations", ["is_overdue_flag"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_priority"), "agent_recommendations", ["priority"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_recommendation_type"), "agent_recommendations", ["recommendation_type"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_run_id"), "agent_recommendations", ["run_id"], unique=False)
        op.create_index(op.f("ix_agent_recommendations_status"), "agent_recommendations", ["status"], unique=False)


def downgrade() -> None:
    op.drop_index(op.f("ix_agent_recommendations_status"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_run_id"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_recommendation_type"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_priority"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_is_overdue_flag"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_id"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_hazard_id"), table_name="agent_recommendations")
    op.drop_index(op.f("ix_agent_recommendations_created_at"), table_name="agent_recommendations")
    op.drop_table("agent_recommendations")

    op.drop_index(op.f("ix_agent_activity_logs_tool_name"), table_name="agent_activity_logs")
    op.drop_index(op.f("ix_agent_activity_logs_step_status"), table_name="agent_activity_logs")
    op.drop_index(op.f("ix_agent_activity_logs_stage"), table_name="agent_activity_logs")
    op.drop_index(op.f("ix_agent_activity_logs_run_id"), table_name="agent_activity_logs")
    op.drop_index(op.f("ix_agent_activity_logs_id"), table_name="agent_activity_logs")
    op.drop_index(op.f("ix_agent_activity_logs_hazard_id"), table_name="agent_activity_logs")
    op.drop_index(op.f("ix_agent_activity_logs_created_at"), table_name="agent_activity_logs")
    op.drop_table("agent_activity_logs")

    op.drop_index(op.f("ix_agent_runs_trigger_type"), table_name="agent_runs")
    op.drop_index(op.f("ix_agent_runs_status"), table_name="agent_runs")
    op.drop_index(op.f("ix_agent_runs_started_at"), table_name="agent_runs")
    op.drop_index(op.f("ix_agent_runs_id"), table_name="agent_runs")
    op.drop_index(op.f("ix_agent_runs_hazard_id"), table_name="agent_runs")
    op.drop_table("agent_runs")
