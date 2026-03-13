from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
from database import Base


class EmailTemplate(Base):
    __tablename__ = "email_template"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(200), nullable=False)
    subject = Column(String(500), nullable=False)
    body_html = Column(Text, nullable=False)
    body_text = Column(Text)
    category = Column(String(50))
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now())


class EmailSequence(Base):
    __tablename__ = "email_sequence"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(200), nullable=False)
    description = Column(Text)
    status = Column(String(20), default="draft")
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now())

    steps = relationship(
        "SequenceStep",
        back_populates="sequence",
        lazy="selectin",
        order_by="SequenceStep.step_order",
    )
    enrollments = relationship(
        "SequenceEnrollment",
        back_populates="sequence",
        lazy="selectin",
    )


class SequenceStep(Base):
    __tablename__ = "sequence_step"
    id = Column(Integer, primary_key=True, autoincrement=True)
    sequence_id = Column(Integer, ForeignKey("email_sequence.id"), nullable=False, index=True)
    step_order = Column(Integer, nullable=False)
    delay_days = Column(Integer, default=0)
    delay_hours = Column(Integer, default=0)
    template_id = Column(Integer, ForeignKey("email_template.id"), nullable=True)
    subject_override = Column(String(500))
    body_override = Column(Text)
    step_type = Column(String(20), default="email")
    created_at = Column(DateTime, server_default=func.now())

    sequence = relationship("EmailSequence", back_populates="steps")
    template = relationship("EmailTemplate", lazy="selectin")


class SequenceEnrollment(Base):
    __tablename__ = "sequence_enrollment"
    id = Column(Integer, primary_key=True, autoincrement=True)
    sequence_id = Column(Integer, ForeignKey("email_sequence.id"), nullable=False, index=True)
    lead_id = Column(Integer, ForeignKey("crm_lead.id"), nullable=False, index=True)
    status = Column(String(20), default="active")
    current_step = Column(Integer, default=0)
    next_send_at = Column(DateTime)
    enrolled_at = Column(DateTime, server_default=func.now())
    completed_at = Column(DateTime)
    paused_at = Column(DateTime)

    sequence = relationship("EmailSequence", back_populates="enrollments")
    lead = relationship("Lead", lazy="selectin")


class EmailLog(Base):
    __tablename__ = "email_log"
    id = Column(Integer, primary_key=True, autoincrement=True)
    lead_id = Column(Integer, ForeignKey("crm_lead.id"), nullable=False, index=True)
    enrollment_id = Column(Integer, ForeignKey("sequence_enrollment.id"), nullable=True, index=True)
    template_id = Column(Integer, ForeignKey("email_template.id"), nullable=True)
    sequence_step_id = Column(Integer, ForeignKey("sequence_step.id"), nullable=True)
    subject = Column(String(500))
    body_html = Column(Text)
    body_text = Column(Text)
    to_email = Column(String(254), nullable=False)
    from_email = Column(String(254))
    status = Column(String(20), default="queued")
    sent_at = Column(DateTime)
    opened_at = Column(DateTime)
    clicked_at = Column(DateTime)
    replied_at = Column(DateTime)
    gmail_message_id = Column(String(100))
    tracking_id = Column(String(36))
    error_message = Column(Text)
    created_at = Column(DateTime, server_default=func.now())

    lead = relationship("Lead", lazy="selectin")
    enrollment = relationship("SequenceEnrollment")


class EmailSettings(Base):
    __tablename__ = "email_settings"
    id = Column(Integer, primary_key=True, autoincrement=True)
    smtp_host = Column(String(200), default="smtp.gmail.com")
    smtp_port = Column(Integer, default=587)
    imap_host = Column(String(200), default="imap.gmail.com")
    imap_port = Column(Integer, default=993)
    email_address = Column(String(254))
    app_password = Column(String(200))
    display_name = Column(String(200))
    daily_send_limit = Column(Integer, default=50)
    sends_today = Column(Integer, default=0)
    last_send_reset = Column(DateTime)
    configured = Column(Boolean, default=False)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now())


class WorkflowRule(Base):
    __tablename__ = "workflow_rule"
    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(200), nullable=False)
    description = Column(Text)
    trigger_type = Column(String(50), nullable=False)
    trigger_config = Column(Text)
    action_type = Column(String(50), nullable=False)
    action_config = Column(Text)
    active = Column(Boolean, default=True)
    priority = Column(Integer, default=0)
    created_at = Column(DateTime, server_default=func.now())
    updated_at = Column(DateTime, server_default=func.now())
