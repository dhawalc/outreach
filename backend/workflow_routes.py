from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from database import get_db
from email_models import WorkflowRule, EmailLog, SequenceEnrollment
from models import Lead, Deal, Stage, Activity
from pydantic import BaseModel
from typing import Optional
from datetime import datetime, timedelta
import json
import logging

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/workflows", tags=["workflows"])

ALLOWED_TRIGGER_TYPES = {
    "lead_connected",
    "lead_approved",
    "lead_scored_high",
    "email_replied",
    "no_reply_days",
}

ALLOWED_ACTION_TYPES = {
    "enroll_sequence",
    "move_stage",
    "create_activity",
    "send_email",
    "notify",
}


# ── Pydantic Schemas ──────────────────────────────────────────────────

class WorkflowCreateRequest(BaseModel):
    name: str
    description: Optional[str] = None
    trigger_type: str
    trigger_config: dict = {}
    action_type: str
    action_config: dict = {}
    active: Optional[bool] = True
    priority: Optional[int] = 0


class WorkflowUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    trigger_type: Optional[str] = None
    trigger_config: Optional[dict] = None
    action_type: Optional[str] = None
    action_config: Optional[dict] = None
    active: Optional[bool] = None
    priority: Optional[int] = None


# ── Helpers ───────────────────────────────────────────────────────────

def _rule_to_dict(rule: WorkflowRule, parse_configs: bool = False) -> dict:
    result = {
        "id": rule.id,
        "name": rule.name,
        "description": rule.description,
        "trigger_type": rule.trigger_type,
        "action_type": rule.action_type,
        "active": rule.active,
        "priority": rule.priority,
        "created_at": str(rule.created_at) if rule.created_at else None,
        "updated_at": str(rule.updated_at) if rule.updated_at else None,
    }
    if parse_configs:
        try:
            result["trigger_config"] = json.loads(rule.trigger_config) if rule.trigger_config else {}
        except (json.JSONDecodeError, TypeError):
            result["trigger_config"] = {}
        try:
            result["action_config"] = json.loads(rule.action_config) if rule.action_config else {}
        except (json.JSONDecodeError, TypeError):
            result["action_config"] = {}
    return result


# ── CRUD Endpoints ────────────────────────────────────────────────────

@router.get("")
async def list_workflows(db: AsyncSession = Depends(get_db)):
    """List all workflow rules."""
    result = await db.execute(
        select(WorkflowRule).order_by(WorkflowRule.priority.desc(), WorkflowRule.id)
    )
    rules = result.scalars().all()
    return [_rule_to_dict(r) for r in rules]


@router.post("")
async def create_workflow(body: WorkflowCreateRequest, db: AsyncSession = Depends(get_db)):
    """Create a new workflow rule."""
    if body.trigger_type not in ALLOWED_TRIGGER_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid trigger_type '{body.trigger_type}'. Must be one of: {', '.join(sorted(ALLOWED_TRIGGER_TYPES))}",
        )
    if body.action_type not in ALLOWED_ACTION_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid action_type '{body.action_type}'. Must be one of: {', '.join(sorted(ALLOWED_ACTION_TYPES))}",
        )

    rule = WorkflowRule(
        name=body.name,
        description=body.description or "",
        trigger_type=body.trigger_type,
        trigger_config=json.dumps(body.trigger_config),
        action_type=body.action_type,
        action_config=json.dumps(body.action_config),
        active=body.active if body.active is not None else True,
        priority=body.priority if body.priority is not None else 0,
    )
    db.add(rule)
    await db.commit()
    await db.refresh(rule)
    return _rule_to_dict(rule, parse_configs=True)


@router.get("/{rule_id}")
async def get_workflow(rule_id: int, db: AsyncSession = Depends(get_db)):
    """Get a workflow rule by ID with parsed configs."""
    result = await db.execute(select(WorkflowRule).where(WorkflowRule.id == rule_id))
    rule = result.scalars().first()
    if not rule:
        raise HTTPException(status_code=404, detail="Workflow rule not found")
    return _rule_to_dict(rule, parse_configs=True)


@router.put("/{rule_id}")
async def update_workflow(rule_id: int, body: WorkflowUpdateRequest, db: AsyncSession = Depends(get_db)):
    """Update a workflow rule (partial update)."""
    result = await db.execute(select(WorkflowRule).where(WorkflowRule.id == rule_id))
    rule = result.scalars().first()
    if not rule:
        raise HTTPException(status_code=404, detail="Workflow rule not found")

    update_data = body.model_dump(exclude_unset=True)

    if "trigger_type" in update_data and update_data["trigger_type"] not in ALLOWED_TRIGGER_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid trigger_type '{update_data['trigger_type']}'. Must be one of: {', '.join(sorted(ALLOWED_TRIGGER_TYPES))}",
        )
    if "action_type" in update_data and update_data["action_type"] not in ALLOWED_ACTION_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid action_type '{update_data['action_type']}'. Must be one of: {', '.join(sorted(ALLOWED_ACTION_TYPES))}",
        )

    for key, value in update_data.items():
        if key in ("trigger_config", "action_config"):
            setattr(rule, key, json.dumps(value))
        else:
            setattr(rule, key, value)

    rule.updated_at = datetime.now()
    await db.commit()
    await db.refresh(rule)
    return _rule_to_dict(rule, parse_configs=True)


@router.delete("/{rule_id}")
async def delete_workflow(rule_id: int, db: AsyncSession = Depends(get_db)):
    """Delete a workflow rule."""
    result = await db.execute(select(WorkflowRule).where(WorkflowRule.id == rule_id))
    rule = result.scalars().first()
    if not rule:
        raise HTTPException(status_code=404, detail="Workflow rule not found")

    await db.delete(rule)
    await db.commit()
    return {"status": "deleted", "id": rule_id}


@router.post("/{rule_id}/toggle")
async def toggle_workflow(rule_id: int, db: AsyncSession = Depends(get_db)):
    """Toggle the active status of a workflow rule."""
    result = await db.execute(select(WorkflowRule).where(WorkflowRule.id == rule_id))
    rule = result.scalars().first()
    if not rule:
        raise HTTPException(status_code=404, detail="Workflow rule not found")

    rule.active = not rule.active
    rule.updated_at = datetime.now()
    await db.commit()
    await db.refresh(rule)
    return {"id": rule.id, "name": rule.name, "active": rule.active}


# ── Workflow Evaluation Engine ────────────────────────────────────────

async def _find_trigger_matches(rule: WorkflowRule, trigger_config: dict, db: AsyncSession) -> list:
    """Find entities matching the rule's trigger condition."""
    matches = []

    if rule.trigger_type == "lead_approved":
        min_score = trigger_config.get("min_score", 0)
        query = select(Lead).where(Lead.disqualified == False)
        result = await db.execute(query.limit(100))
        leads = result.scalars().all()
        for lead in leads:
            matches.append({"type": "lead", "id": lead.id, "lead": lead})

    elif rule.trigger_type == "lead_connected":
        query = (
            select(Deal)
            .join(Stage, Deal.stage_id == Stage.id)
            .where(Stage.name == "Connected")
        )
        result = await db.execute(query.limit(100))
        deals = result.scalars().all()
        for deal in deals:
            matches.append({"type": "deal", "id": deal.id, "deal": deal, "lead_id": deal.lead_id})

    elif rule.trigger_type == "no_reply_days":
        days = trigger_config.get("days", 3)
        cutoff = datetime.now() - timedelta(days=days)
        query = (
            select(EmailLog)
            .where(
                EmailLog.sent_at <= cutoff,
                EmailLog.replied_at.is_(None),
                EmailLog.status == "sent",
            )
        )
        result = await db.execute(query.limit(100))
        logs = result.scalars().all()
        for log in logs:
            matches.append({"type": "email_log", "id": log.id, "lead_id": log.lead_id})

    elif rule.trigger_type == "email_replied":
        query = select(EmailLog).where(EmailLog.replied_at.isnot(None))
        result = await db.execute(query.limit(100))
        logs = result.scalars().all()
        for log in logs:
            matches.append({"type": "email_log", "id": log.id, "lead_id": log.lead_id})

    return matches


async def _execute_action(rule: WorkflowRule, action_config: dict, match: dict, db: AsyncSession) -> bool:
    """Execute the rule's action for a given trigger match. Returns True if action was taken."""
    try:
        if rule.action_type == "enroll_sequence":
            sequence_id = action_config.get("sequence_id")
            if not sequence_id:
                logger.warning("enroll_sequence action missing sequence_id in rule %s", rule.id)
                return False

            lead_id = match.get("lead_id") or (match.get("lead").id if match.get("lead") else None)
            if not lead_id:
                return False

            # Check if already enrolled
            existing = await db.execute(
                select(SequenceEnrollment).where(
                    SequenceEnrollment.sequence_id == sequence_id,
                    SequenceEnrollment.lead_id == lead_id,
                    SequenceEnrollment.status == "active",
                )
            )
            if existing.scalars().first():
                return False

            enrollment = SequenceEnrollment(
                sequence_id=sequence_id,
                lead_id=lead_id,
                status="active",
                current_step=0,
            )
            db.add(enrollment)
            logger.info("Enrolled lead %d in sequence %d (rule: %s)", lead_id, sequence_id, rule.name)
            return True

        elif rule.action_type == "move_stage":
            stage_name = action_config.get("stage_name")
            if not stage_name:
                logger.warning("move_stage action missing stage_name in rule %s", rule.id)
                return False

            stage_result = await db.execute(
                select(Stage).where(Stage.name == stage_name).limit(1)
            )
            stage = stage_result.scalars().first()
            if not stage:
                logger.warning("Stage '%s' not found for rule %s", stage_name, rule.id)
                return False

            deal = match.get("deal")
            if deal:
                deal.stage_id = stage.id
                logger.info("Moved deal %d to stage '%s' (rule: %s)", deal.id, stage_name, rule.name)
                return True

            # If match has a lead, find their deal
            lead_id = match.get("lead_id") or (match.get("lead").id if match.get("lead") else None)
            if lead_id:
                deal_result = await db.execute(
                    select(Deal).where(Deal.lead_id == lead_id).limit(1)
                )
                deal = deal_result.scalars().first()
                if deal:
                    deal.stage_id = stage.id
                    logger.info("Moved deal %d to stage '%s' (rule: %s)", deal.id, stage_name, rule.name)
                    return True
            return False

        elif rule.action_type == "create_activity":
            activity_type = action_config.get("type", "note")
            content = action_config.get("content", "Auto: workflow triggered")

            lead_id = match.get("lead_id") or (match.get("lead").id if match.get("lead") else None)
            if not lead_id:
                return False

            activity = Activity(
                lead_id=lead_id,
                type=activity_type,
                content=content,
            )
            db.add(activity)
            logger.info("Created activity for lead %d (rule: %s)", lead_id, rule.name)
            return True

        elif rule.action_type == "notify":
            message = action_config.get("message", "Workflow notification")
            lead_id = match.get("lead_id") or (match.get("lead").id if match.get("lead") else None)
            logger.info("NOTIFY [rule: %s] lead_id=%s: %s", rule.name, lead_id, message)
            return True

        elif rule.action_type == "send_email":
            # Placeholder for future email sending integration
            logger.info("send_email action triggered for rule %s (not yet implemented)", rule.name)
            return False

    except Exception as e:
        logger.error("Error executing action for rule %d (%s): %s", rule.id, rule.name, str(e))
        return False

    return False


@router.post("/evaluate")
async def evaluate_workflows(db: AsyncSession = Depends(get_db)):
    """Evaluate all active workflow rules and execute matching actions."""
    result = await db.execute(
        select(WorkflowRule)
        .where(WorkflowRule.active == True)
        .order_by(WorkflowRule.priority.desc())
    )
    rules = result.scalars().all()

    total_actions = 0
    details = []

    for rule in rules:
        try:
            trigger_config = json.loads(rule.trigger_config) if rule.trigger_config else {}
        except (json.JSONDecodeError, TypeError):
            trigger_config = {}

        try:
            action_config = json.loads(rule.action_config) if rule.action_config else {}
        except (json.JSONDecodeError, TypeError):
            action_config = {}

        matches = await _find_trigger_matches(rule, trigger_config, db)
        actions_taken = 0

        for match in matches:
            success = await _execute_action(rule, action_config, match, db)
            if success:
                actions_taken += 1

        total_actions += actions_taken
        details.append({
            "rule_name": rule.name,
            "trigger_type": rule.trigger_type,
            "matches": len(matches),
            "actions": actions_taken,
        })

    await db.commit()

    logger.info("Workflow evaluation complete: %d rules, %d actions taken", len(rules), total_actions)

    return {
        "rules_evaluated": len(rules),
        "actions_taken": total_actions,
        "details": details,
    }


# ── Preset Workflows ─────────────────────────────────────────────────

@router.post("/presets")
async def create_preset_workflows(db: AsyncSession = Depends(get_db)):
    """Create common preset workflow rules."""
    presets = [
        {
            "name": "Auto-enroll connected leads",
            "description": "Automatically enroll leads into a sequence when they reach the Connected stage",
            "trigger_type": "lead_connected",
            "trigger_config": json.dumps({}),
            "action_type": "enroll_sequence",
            "action_config": json.dumps({"sequence_id": 1}),
            "active": True,
            "priority": 10,
        },
        {
            "name": "Flag hot leads",
            "description": "Create an activity note when a lead replies to an email",
            "trigger_type": "email_replied",
            "trigger_config": json.dumps({}),
            "action_type": "create_activity",
            "action_config": json.dumps({"type": "note", "content": "HOT: Lead replied to outreach"}),
            "active": True,
            "priority": 20,
        },
        {
            "name": "Follow up stale leads",
            "description": "Flag leads that have not replied within 3 days for follow-up",
            "trigger_type": "no_reply_days",
            "trigger_config": json.dumps({"days": 3}),
            "action_type": "create_activity",
            "action_config": json.dumps({"type": "note", "content": "Needs follow-up: no reply in 3 days"}),
            "active": True,
            "priority": 5,
        },
    ]

    created_workflows = []
    for preset in presets:
        rule = WorkflowRule(**preset)
        db.add(rule)
        await db.flush()
        created_workflows.append({"id": rule.id, "name": rule.name})

    await db.commit()

    logger.info("Created %d preset workflows", len(created_workflows))

    return {
        "created": len(created_workflows),
        "workflows": created_workflows,
    }
