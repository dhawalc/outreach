from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, RedirectResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func, delete, and_
from sqlalchemy.orm import selectinload
from database import get_db
from email_models import (
    EmailTemplate,
    EmailSequence,
    SequenceStep,
    SequenceEnrollment,
    EmailLog,
    EmailSettings,
)
from models import Lead
from email_service import email_service
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta
import uuid

router = APIRouter(prefix="/api/email", tags=["email"])
settings_router = APIRouter(prefix="/api/settings", tags=["settings"])

# 1x1 transparent GIF for open-tracking pixel
PIXEL_GIF = (
    b"\x47\x49\x46\x38\x39\x61\x01\x00\x01\x00\x80\x00\x00\xff\xff\xff"
    b"\x00\x00\x00\x21\xf9\x04\x00\x00\x00\x00\x00\x2c\x00\x00\x00\x00"
    b"\x01\x00\x01\x00\x00\x02\x02\x44\x01\x00\x3b"
)


# ── Pydantic request/response schemas ────────────────────────────────


class TemplateCreate(BaseModel):
    name: str
    subject: str
    body_html: str
    body_text: Optional[str] = None
    category: Optional[str] = None


class TemplateUpdate(BaseModel):
    name: Optional[str] = None
    subject: Optional[str] = None
    body_html: Optional[str] = None
    body_text: Optional[str] = None
    category: Optional[str] = None


class StepCreate(BaseModel):
    step_order: int
    delay_days: int
    delay_hours: Optional[int] = 0
    template_id: Optional[int] = None
    subject_override: Optional[str] = None
    body_override: Optional[str] = None


class StepUpdate(BaseModel):
    step_order: Optional[int] = None
    delay_days: Optional[int] = None
    delay_hours: Optional[int] = None
    template_id: Optional[int] = None
    subject_override: Optional[str] = None
    body_override: Optional[str] = None


class SequenceCreate(BaseModel):
    name: str
    description: Optional[str] = None
    steps: list[StepCreate] = []


class SequenceUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


class EnrollRequest(BaseModel):
    lead_ids: list[int]


class SendEmailRequest(BaseModel):
    lead_id: int
    subject: str
    body_html: str
    body_text: Optional[str] = None


class SendTemplateRequest(BaseModel):
    template_id: int
    subject_override: Optional[str] = None
    body_override: Optional[str] = None


# ── Template endpoints ────────────────────────────────────────────────


@router.get("/templates")
async def list_templates(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailTemplate).order_by(EmailTemplate.created_at.desc())
    )
    templates = result.scalars().all()
    return [
        {
            "id": t.id,
            "name": t.name,
            "subject": t.subject,
            "category": t.category,
            "created_at": str(t.created_at) if t.created_at else None,
        }
        for t in templates
    ]


@router.post("/templates")
async def create_template(body: TemplateCreate, db: AsyncSession = Depends(get_db)):
    template = EmailTemplate(
        name=body.name,
        subject=body.subject,
        body_html=body.body_html,
        body_text=body.body_text,
        category=body.category,
    )
    db.add(template)
    await db.commit()
    await db.refresh(template)
    return {
        "id": template.id,
        "name": template.name,
        "subject": template.subject,
        "body_html": template.body_html,
        "body_text": template.body_text,
        "category": template.category,
        "created_at": str(template.created_at) if template.created_at else None,
        "updated_at": str(template.updated_at) if template.updated_at else None,
    }


@router.get("/templates/{template_id}")
async def get_template(template_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailTemplate).where(EmailTemplate.id == template_id)
    )
    template = result.scalars().first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    return {
        "id": template.id,
        "name": template.name,
        "subject": template.subject,
        "body_html": template.body_html,
        "body_text": template.body_text,
        "category": template.category,
        "created_at": str(template.created_at) if template.created_at else None,
        "updated_at": str(template.updated_at) if template.updated_at else None,
    }


@router.put("/templates/{template_id}")
async def update_template(
    template_id: int, body: TemplateUpdate, db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(EmailTemplate).where(EmailTemplate.id == template_id)
    )
    template = result.scalars().first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    update_data = body.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(template, key, value)
    template.updated_at = datetime.now()

    await db.commit()
    await db.refresh(template)
    return {
        "id": template.id,
        "name": template.name,
        "subject": template.subject,
        "body_html": template.body_html,
        "body_text": template.body_text,
        "category": template.category,
        "created_at": str(template.created_at) if template.created_at else None,
        "updated_at": str(template.updated_at) if template.updated_at else None,
    }


@router.delete("/templates/{template_id}")
async def delete_template(template_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailTemplate).where(EmailTemplate.id == template_id)
    )
    template = result.scalars().first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    await db.delete(template)
    await db.commit()
    return {"status": "deleted", "id": template_id}


# ── Sequence endpoints ────────────────────────────────────────────────


@router.get("/sequences")
async def list_sequences(db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailSequence).order_by(EmailSequence.created_at.desc())
    )
    sequences = result.scalars().unique().all()

    items = []
    for seq in sequences:
        step_count = len(seq.steps) if seq.steps else 0
        enrollment_count = len(seq.enrollments) if seq.enrollments else 0
        items.append(
            {
                "id": seq.id,
                "name": seq.name,
                "description": seq.description,
                "status": seq.status,
                "step_count": step_count,
                "enrollment_count": enrollment_count,
                "created_at": str(seq.created_at) if seq.created_at else None,
            }
        )
    return items


@router.post("/sequences")
async def create_sequence(body: SequenceCreate, db: AsyncSession = Depends(get_db)):
    sequence = EmailSequence(
        name=body.name,
        description=body.description,
        status="draft",
    )
    db.add(sequence)
    await db.flush()

    for step_data in body.steps:
        step = SequenceStep(
            sequence_id=sequence.id,
            step_order=step_data.step_order,
            delay_days=step_data.delay_days,
            delay_hours=step_data.delay_hours or 0,
            template_id=step_data.template_id,
            subject_override=step_data.subject_override,
            body_override=step_data.body_override,
        )
        db.add(step)

    await db.commit()
    await db.refresh(sequence)

    return {
        "id": sequence.id,
        "name": sequence.name,
        "description": sequence.description,
        "status": sequence.status,
        "steps": [
            {
                "id": s.id,
                "step_order": s.step_order,
                "delay_days": s.delay_days,
                "delay_hours": s.delay_hours,
                "template_id": s.template_id,
                "subject_override": s.subject_override,
                "body_override": s.body_override,
            }
            for s in sequence.steps
        ],
        "created_at": str(sequence.created_at) if sequence.created_at else None,
    }


@router.get("/sequences/{sequence_id}")
async def get_sequence(sequence_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailSequence).where(EmailSequence.id == sequence_id)
    )
    seq = result.scalars().first()
    if not seq:
        raise HTTPException(status_code=404, detail="Sequence not found")

    # Enrollment count by status
    status_counts = {}
    if seq.enrollments:
        for enrollment in seq.enrollments:
            status = enrollment.status or "unknown"
            status_counts[status] = status_counts.get(status, 0) + 1

    return {
        "id": seq.id,
        "name": seq.name,
        "description": seq.description,
        "status": seq.status,
        "created_at": str(seq.created_at) if seq.created_at else None,
        "updated_at": str(seq.updated_at) if seq.updated_at else None,
        "steps": [
            {
                "id": s.id,
                "step_order": s.step_order,
                "delay_days": s.delay_days,
                "delay_hours": s.delay_hours,
                "template_id": s.template_id,
                "subject_override": s.subject_override,
                "body_override": s.body_override,
                "template": {
                    "id": s.template.id,
                    "name": s.template.name,
                    "subject": s.template.subject,
                }
                if s.template
                else None,
            }
            for s in (seq.steps or [])
        ],
        "enrollment_stats": status_counts,
    }


@router.put("/sequences/{sequence_id}")
async def update_sequence(
    sequence_id: int, body: SequenceUpdate, db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(EmailSequence).where(EmailSequence.id == sequence_id)
    )
    seq = result.scalars().first()
    if not seq:
        raise HTTPException(status_code=404, detail="Sequence not found")

    update_data = body.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(seq, key, value)
    seq.updated_at = datetime.now()

    await db.commit()
    await db.refresh(seq)
    return {
        "id": seq.id,
        "name": seq.name,
        "description": seq.description,
        "status": seq.status,
        "updated_at": str(seq.updated_at) if seq.updated_at else None,
    }


@router.post("/sequences/{sequence_id}/activate")
async def activate_sequence(sequence_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailSequence).where(EmailSequence.id == sequence_id)
    )
    seq = result.scalars().first()
    if not seq:
        raise HTTPException(status_code=404, detail="Sequence not found")

    seq.status = "active"
    seq.updated_at = datetime.now()
    await db.commit()
    return {"status": "active", "id": sequence_id}


@router.post("/sequences/{sequence_id}/pause")
async def pause_sequence(sequence_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailSequence).where(EmailSequence.id == sequence_id)
    )
    seq = result.scalars().first()
    if not seq:
        raise HTTPException(status_code=404, detail="Sequence not found")

    seq.status = "paused"
    seq.updated_at = datetime.now()
    await db.commit()
    return {"status": "paused", "id": sequence_id}


# ── Sequence step endpoints ───────────────────────────────────────────


@router.post("/sequences/{sequence_id}/steps")
async def add_step(
    sequence_id: int, body: StepCreate, db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(EmailSequence).where(EmailSequence.id == sequence_id)
    )
    seq = result.scalars().first()
    if not seq:
        raise HTTPException(status_code=404, detail="Sequence not found")

    step = SequenceStep(
        sequence_id=sequence_id,
        step_order=body.step_order,
        delay_days=body.delay_days,
        delay_hours=body.delay_hours or 0,
        template_id=body.template_id,
        subject_override=body.subject_override,
        body_override=body.body_override,
    )
    db.add(step)
    await db.commit()
    await db.refresh(step)
    return {
        "id": step.id,
        "sequence_id": step.sequence_id,
        "step_order": step.step_order,
        "delay_days": step.delay_days,
        "delay_hours": step.delay_hours,
        "template_id": step.template_id,
        "subject_override": step.subject_override,
        "body_override": step.body_override,
    }


@router.put("/sequences/{sequence_id}/steps/{step_id}")
async def update_step(
    sequence_id: int,
    step_id: int,
    body: StepUpdate,
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(SequenceStep).where(
            SequenceStep.id == step_id,
            SequenceStep.sequence_id == sequence_id,
        )
    )
    step = result.scalars().first()
    if not step:
        raise HTTPException(status_code=404, detail="Step not found")

    update_data = body.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(step, key, value)

    await db.commit()
    await db.refresh(step)
    return {
        "id": step.id,
        "sequence_id": step.sequence_id,
        "step_order": step.step_order,
        "delay_days": step.delay_days,
        "delay_hours": step.delay_hours,
        "template_id": step.template_id,
        "subject_override": step.subject_override,
        "body_override": step.body_override,
    }


@router.delete("/sequences/{sequence_id}/steps/{step_id}")
async def delete_step(
    sequence_id: int, step_id: int, db: AsyncSession = Depends(get_db)
):
    result = await db.execute(
        select(SequenceStep).where(
            SequenceStep.id == step_id,
            SequenceStep.sequence_id == sequence_id,
        )
    )
    step = result.scalars().first()
    if not step:
        raise HTTPException(status_code=404, detail="Step not found")

    await db.delete(step)
    await db.commit()
    return {"status": "deleted", "id": step_id}


# ── Enrollment endpoints ──────────────────────────────────────────────


@router.post("/sequences/{sequence_id}/enroll")
async def enroll_leads(
    sequence_id: int, body: EnrollRequest, db: AsyncSession = Depends(get_db)
):
    # Verify sequence exists
    result = await db.execute(
        select(EmailSequence).where(EmailSequence.id == sequence_id)
    )
    seq = result.scalars().first()
    if not seq:
        raise HTTPException(status_code=404, detail="Sequence not found")

    if not seq.steps:
        raise HTTPException(
            status_code=400, detail="Sequence has no steps to enroll into"
        )

    # Find first step to calculate initial next_send_at
    first_step = sorted(seq.steps, key=lambda s: s.step_order)[0]
    delay = timedelta(days=first_step.delay_days, hours=first_step.delay_hours or 0)

    # Get already enrolled lead_ids for this sequence
    existing_result = await db.execute(
        select(SequenceEnrollment.lead_id).where(
            SequenceEnrollment.sequence_id == sequence_id,
            SequenceEnrollment.status.in_(["active", "paused"]),
        )
    )
    already_enrolled = set(existing_result.scalars().all())

    enrolled = 0
    skipped = 0
    for lead_id in body.lead_ids:
        if lead_id in already_enrolled:
            skipped += 1
            continue

        # Verify lead exists
        lead_result = await db.execute(select(Lead).where(Lead.id == lead_id))
        lead = lead_result.scalars().first()
        if not lead:
            skipped += 1
            continue

        enrollment = SequenceEnrollment(
            sequence_id=sequence_id,
            lead_id=lead_id,
            status="active",
            current_step=0,
            next_send_at=datetime.now() + delay,
        )
        db.add(enrollment)
        enrolled += 1

    await db.commit()
    return {"enrolled": enrolled, "skipped": skipped}


@router.get("/enrollments")
async def list_enrollments(
    lead_id: Optional[int] = Query(None),
    sequence_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None),
    db: AsyncSession = Depends(get_db),
):
    query = select(SequenceEnrollment).options(
        selectinload(SequenceEnrollment.lead),
        selectinload(SequenceEnrollment.sequence),
    ).order_by(
        SequenceEnrollment.enrolled_at.desc()
    )

    if lead_id is not None:
        query = query.where(SequenceEnrollment.lead_id == lead_id)
    if sequence_id is not None:
        query = query.where(SequenceEnrollment.sequence_id == sequence_id)
    if status is not None:
        query = query.where(SequenceEnrollment.status == status)

    result = await db.execute(query)
    enrollments = result.scalars().all()

    items = []
    for e in enrollments:
        lead_name = ""
        if e.lead:
            lead_name = f"{e.lead.first_name or ''} {e.lead.last_name or ''}".strip()
        sequence_name = e.sequence.name if e.sequence else ""

        items.append(
            {
                "id": e.id,
                "lead_id": e.lead_id,
                "lead_name": lead_name,
                "sequence_id": e.sequence_id,
                "sequence_name": sequence_name,
                "status": e.status,
                "current_step": e.current_step,
                "next_send_at": str(e.next_send_at) if e.next_send_at else None,
                "enrolled_at": str(e.enrolled_at) if e.enrolled_at else None,
                "completed_at": str(e.completed_at) if e.completed_at else None,
            }
        )
    return items


@router.post("/enrollments/{enrollment_id}/pause")
async def pause_enrollment(enrollment_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SequenceEnrollment).where(SequenceEnrollment.id == enrollment_id)
    )
    enrollment = result.scalars().first()
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    enrollment.status = "paused"
    enrollment.paused_at = datetime.now()
    await db.commit()
    return {"status": "paused", "id": enrollment_id}


@router.post("/enrollments/{enrollment_id}/resume")
async def resume_enrollment(enrollment_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SequenceEnrollment).where(SequenceEnrollment.id == enrollment_id)
    )
    enrollment = result.scalars().first()
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    enrollment.status = "active"
    enrollment.paused_at = None
    await db.commit()
    return {"status": "active", "id": enrollment_id}


@router.delete("/enrollments/{enrollment_id}")
async def unenroll(enrollment_id: int, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(SequenceEnrollment).where(SequenceEnrollment.id == enrollment_id)
    )
    enrollment = result.scalars().first()
    if not enrollment:
        raise HTTPException(status_code=404, detail="Enrollment not found")

    await db.delete(enrollment)
    await db.commit()
    return {"status": "deleted", "id": enrollment_id}


# ── Email sending endpoints ───────────────────────────────────────────


@router.post("/send")
async def send_email(body: SendEmailRequest, db: AsyncSession = Depends(get_db)):
    # Verify lead exists and has an email
    result = await db.execute(select(Lead).where(Lead.id == body.lead_id))
    lead = result.scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    if not lead.email:
        raise HTTPException(status_code=400, detail="Lead has no email address")

    tracking_id = str(uuid.uuid4())

    result = email_service.send_email(
        to_email=lead.email,
        subject=body.subject,
        body_html=body.body_html,
        body_text=body.body_text,
        tracking_id=tracking_id,
    )
    if result["success"]:
        status = "sent"
        error = None
    else:
        status = "failed"
        error = result.get("error")

    # Log the email
    log = EmailLog(
        lead_id=lead.id,
        subject=body.subject,
        body_html=body.body_html,
        body_text=body.body_text,
        to_email=lead.email,
        from_email=email_service.email_address,
        status=status,
        sent_at=datetime.now() if status == "sent" else None,
        tracking_id=tracking_id,
        error_message=error,
    )
    db.add(log)
    await db.commit()

    return {
        "success": status == "sent",
        "tracking_id": tracking_id,
        "error": error,
    }


@router.post("/send-to-lead/{lead_id}")
async def send_template_to_lead(
    lead_id: int, body: SendTemplateRequest, db: AsyncSession = Depends(get_db)
):
    # Verify lead
    result = await db.execute(select(Lead).where(Lead.id == lead_id))
    lead = result.scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    if not lead.email:
        raise HTTPException(status_code=400, detail="Lead has no email address")

    # Verify template
    tmpl_result = await db.execute(
        select(EmailTemplate).where(EmailTemplate.id == body.template_id)
    )
    template = tmpl_result.scalars().first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    # Render template with lead data
    lead_data = {
        "first_name": lead.first_name or "",
        "last_name": lead.last_name or "",
        "email": lead.email or "",
        "company_name": lead.company_name or "",
        "title": lead.title or "",
        "city_name": lead.city_name or "",
    }

    subject = body.subject_override or template.subject
    body_html = body.body_override or template.body_html
    body_html = email_service.render_template(body_html, lead_data)
    subject = email_service.render_template(subject, lead_data)

    tracking_id = str(uuid.uuid4())

    result = email_service.send_email(
        to_email=lead.email,
        subject=subject,
        body_html=body_html,
        tracking_id=tracking_id,
    )
    if result["success"]:
        status = "sent"
        error = None
    else:
        status = "failed"
        error = result.get("error")

    log = EmailLog(
        lead_id=lead.id,
        template_id=template.id,
        subject=subject,
        body_html=body_html,
        to_email=lead.email,
        from_email=email_service.email_address,
        status=status,
        sent_at=datetime.now() if status == "sent" else None,
        tracking_id=tracking_id,
        error_message=error,
    )
    db.add(log)
    await db.commit()

    return {
        "success": status == "sent",
        "tracking_id": tracking_id,
        "error": error,
    }


# ── Email history & analytics ─────────────────────────────────────────


@router.get("/history")
async def email_history(
    lead_id: Optional[int] = Query(None),
    enrollment_id: Optional[int] = Query(None),
    status: Optional[str] = Query(None),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    query = select(EmailLog).order_by(EmailLog.created_at.desc())

    if lead_id is not None:
        query = query.where(EmailLog.lead_id == lead_id)
    if enrollment_id is not None:
        query = query.where(EmailLog.enrollment_id == enrollment_id)
    if status is not None:
        query = query.where(EmailLog.status == status)

    # Count
    count_q = select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_q)).scalar()

    # Paginate
    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    logs = result.scalars().all()

    return {
        "items": [
            {
                "id": log.id,
                "lead_id": log.lead_id,
                "enrollment_id": log.enrollment_id,
                "template_id": log.template_id,
                "subject": log.subject,
                "to_email": log.to_email,
                "from_email": log.from_email,
                "status": log.status,
                "tracking_id": log.tracking_id,
                "sent_at": str(log.sent_at) if log.sent_at else None,
                "opened_at": str(log.opened_at) if log.opened_at else None,
                "clicked_at": str(log.clicked_at) if log.clicked_at else None,
                "replied_at": str(log.replied_at) if log.replied_at else None,
                "error_message": log.error_message,
                "created_at": str(log.created_at) if log.created_at else None,
            }
            for log in logs
        ],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size if total else 0,
    }


@router.get("/analytics")
async def email_analytics(db: AsyncSession = Depends(get_db)):
    total_sent = (
        await db.execute(
            select(func.count(EmailLog.id)).where(EmailLog.status == "sent")
        )
    ).scalar() or 0

    total_opened = (
        await db.execute(
            select(func.count(EmailLog.id)).where(EmailLog.opened_at.isnot(None))
        )
    ).scalar() or 0

    total_clicked = (
        await db.execute(
            select(func.count(EmailLog.id)).where(EmailLog.clicked_at.isnot(None))
        )
    ).scalar() or 0

    total_replied = (
        await db.execute(
            select(func.count(EmailLog.id)).where(EmailLog.replied_at.isnot(None))
        )
    ).scalar() or 0

    total_bounced = (
        await db.execute(
            select(func.count(EmailLog.id)).where(EmailLog.status == "bounced")
        )
    ).scalar() or 0

    # Sent today
    today_start = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0)
    sent_today = (
        await db.execute(
            select(func.count(EmailLog.id)).where(
                EmailLog.status == "sent",
                EmailLog.sent_at >= today_start,
            )
        )
    ).scalar() or 0

    # Get daily limit from settings
    settings_result = await db.execute(select(EmailSettings).limit(1))
    settings = settings_result.scalars().first()
    daily_limit = settings.daily_send_limit if settings else 50

    open_rate = (total_opened / total_sent * 100) if total_sent > 0 else 0
    click_rate = (total_clicked / total_sent * 100) if total_sent > 0 else 0
    reply_rate = (total_replied / total_sent * 100) if total_sent > 0 else 0

    return {
        "total_sent": total_sent,
        "total_opened": total_opened,
        "total_clicked": total_clicked,
        "total_replied": total_replied,
        "total_bounced": total_bounced,
        "open_rate": round(open_rate, 1),
        "click_rate": round(click_rate, 1),
        "reply_rate": round(reply_rate, 1),
        "sent_today": sent_today,
        "daily_limit": daily_limit,
    }


# ── Tracking endpoints ────────────────────────────────────────────────


@router.get("/track/open/{tracking_id}")
async def track_open(tracking_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(EmailLog).where(EmailLog.tracking_id == tracking_id)
    )
    log = result.scalars().first()
    if log and not log.opened_at:
        log.opened_at = datetime.now()
        await db.commit()

    return Response(content=PIXEL_GIF, media_type="image/gif")


@router.get("/track/click/{tracking_id}")
async def track_click(
    tracking_id: str,
    url: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(EmailLog).where(EmailLog.tracking_id == tracking_id)
    )
    log = result.scalars().first()
    if log and not log.clicked_at:
        log.clicked_at = datetime.now()
        await db.commit()

    return RedirectResponse(url=url)


# ── Settings endpoints ────────────────────────────────────────────────


class EmailSettingsUpdate(BaseModel):
    email_address: str
    app_password: str
    display_name: Optional[str] = None
    smtp_host: Optional[str] = None
    smtp_port: Optional[int] = None
    daily_send_limit: Optional[int] = None


@settings_router.get("/email")
async def get_email_settings(db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(EmailSettings).limit(1))
    settings = result.scalars().first()
    if not settings:
        return {
            "configured": False,
            "email_address": None,
            "display_name": None,
            "smtp_host": "smtp.gmail.com",
            "smtp_port": 587,
            "daily_send_limit": 50,
            "sends_today": 0,
        }

    return {
        "configured": settings.configured or False,
        "email_address": settings.email_address,
        "display_name": settings.display_name,
        "smtp_host": settings.smtp_host,
        "smtp_port": settings.smtp_port,
        "daily_send_limit": settings.daily_send_limit,
        "sends_today": settings.sends_today or 0,
    }


@settings_router.post("/email")
async def save_email_settings(
    body: EmailSettingsUpdate, db: AsyncSession = Depends(get_db)
):
    result = await db.execute(select(EmailSettings).limit(1))
    settings = result.scalars().first()

    if not settings:
        settings = EmailSettings()
        db.add(settings)

    settings.email_address = body.email_address
    settings.app_password = body.app_password
    if body.display_name is not None:
        settings.display_name = body.display_name
    if body.smtp_host is not None:
        settings.smtp_host = body.smtp_host
    if body.smtp_port is not None:
        settings.smtp_port = body.smtp_port
    if body.daily_send_limit is not None:
        settings.daily_send_limit = body.daily_send_limit
    settings.configured = True
    settings.updated_at = datetime.now()

    await db.commit()
    await db.refresh(settings)

    # Configure the email service singleton
    email_service.configure(
        email_address=settings.email_address,
        app_password=settings.app_password,
        display_name=settings.display_name,
        smtp_host=settings.smtp_host,
        smtp_port=settings.smtp_port,
    )

    return {"configured": True}


@settings_router.post("/email/test")
async def test_email_connection(db: AsyncSession = Depends(get_db)):
    try:
        result = email_service.test_connection()
        return result
    except Exception as e:
        return {"success": False, "error": str(e)}


# ── Sequence queue processor ──────────────────────────────────────────


@router.post("/process-queue")
async def process_queue(db: AsyncSession = Depends(get_db)):
    now = datetime.now()

    # Find all active enrollments that are due
    result = await db.execute(
        select(SequenceEnrollment).where(
            SequenceEnrollment.status == "active",
            SequenceEnrollment.next_send_at <= now,
        )
    )
    enrollments = result.scalars().all()

    processed = 0
    sent = 0
    errors = 0

    for enrollment in enrollments:
        processed += 1

        # Load the sequence and its steps
        seq_result = await db.execute(
            select(EmailSequence).where(EmailSequence.id == enrollment.sequence_id)
        )
        sequence = seq_result.scalars().first()
        if not sequence or not sequence.steps:
            errors += 1
            continue

        # Sort steps by step_order
        sorted_steps = sorted(sequence.steps, key=lambda s: s.step_order)

        # Get current step (0-indexed)
        if enrollment.current_step >= len(sorted_steps):
            # All steps completed
            enrollment.status = "completed"
            enrollment.completed_at = now
            continue

        current_step = sorted_steps[enrollment.current_step]

        # Load lead
        lead_result = await db.execute(
            select(Lead).where(Lead.id == enrollment.lead_id)
        )
        lead = lead_result.scalars().first()
        if not lead or not lead.email:
            errors += 1
            continue

        # Determine subject and body
        subject = current_step.subject_override or ""
        body_html = current_step.body_override or ""

        if current_step.template:
            template = current_step.template
            if not subject:
                subject = template.subject
            if not body_html:
                body_html = template.body_html

        # Render template placeholders with lead data
        lead_data = {
            "first_name": lead.first_name or "",
            "last_name": lead.last_name or "",
            "email": lead.email or "",
            "company_name": lead.company_name or "",
            "title": lead.title or "",
            "city_name": lead.city_name or "",
        }
        subject = email_service.render_template(subject, lead_data)
        body_html = email_service.render_template(body_html, lead_data)

        tracking_id = str(uuid.uuid4())

        send_result = email_service.send_email(
            to_email=lead.email,
            subject=subject,
            body_html=body_html,
            tracking_id=tracking_id,
        )
        if send_result["success"]:
            send_status = "sent"
            error_msg = None
            sent += 1
        else:
            send_status = "failed"
            error_msg = send_result.get("error")
            errors += 1

        # Log the email
        log = EmailLog(
            lead_id=lead.id,
            enrollment_id=enrollment.id,
            template_id=current_step.template_id,
            sequence_step_id=current_step.id,
            subject=subject,
            body_html=body_html,
            to_email=lead.email,
            from_email=email_service.email_address,
            status=send_status,
            sent_at=now if send_status == "sent" else None,
            tracking_id=tracking_id,
            error_message=error_msg,
        )
        db.add(log)

        # Advance enrollment on success
        if send_status == "sent":
            enrollment.current_step += 1

            if enrollment.current_step >= len(sorted_steps):
                # All steps completed
                enrollment.status = "completed"
                enrollment.completed_at = now
                enrollment.next_send_at = None
            else:
                # Calculate next send time from next step's delay
                next_step = sorted_steps[enrollment.current_step]
                delay = timedelta(
                    days=next_step.delay_days,
                    hours=next_step.delay_hours or 0,
                )
                enrollment.next_send_at = now + delay

    await db.commit()

    return {
        "processed": processed,
        "sent": sent,
        "errors": errors,
    }
