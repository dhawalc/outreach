import csv
import io
import json
import logging
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

import aiohttp
from fastapi import FastAPI, Depends, Query, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_, case, update, text
from sqlalchemy.ext.asyncio import AsyncSession

from database import get_db, engine, Base, create_tables, AsyncSessionLocal
from models import Lead, Company, Deal, Stage, Activity
from email_routes import router as email_router, settings_router
from workflow_routes import router as workflow_router
from scheduler import router as scheduler_router, start_scheduler, stop_scheduler
from scraper_routes import router as scraper_router
from health_monitor import router as health_router
from email_models import EmailSettings
from email_service import email_service

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

OLLAMA_URL = "http://localhost:11434"
OLLAMA_MODEL = "qwen2.5:7b"

ALLOWED_SORT_FIELDS = {
    "id", "first_name", "last_name", "email",
    "company_name", "city_name", "creation_date", "title",
}

ALLOWED_ACTIVITY_TYPES = {"note", "call", "email", "meeting"}

# Indexes to create on startup (table_name -> list of column names)
STARTUP_INDEXES = {
    "crm_lead": ["disqualified", "email", "company_name", "city_name",
                  "first_name", "last_name", "creation_date"],
    "crm_deal": ["creation_date"],
}


@asynccontextmanager
async def lifespan(app: FastAPI):
    # -- startup --
    # Import email models to register them with Base
    import email_models  # noqa - registers models with Base.metadata

    # Create any new tables (e.g. crm_activity, email_template, email_sequence, etc.)
    await create_tables()

    # Create indexes if they don't exist
    async with engine.begin() as conn:
        for table, columns in STARTUP_INDEXES.items():
            for col in columns:
                idx_name = f"ix_{table}_{col}"
                await conn.execute(
                    text(f"CREATE INDEX IF NOT EXISTS {idx_name} ON {table} ({col})")
                )

        # Indexes for email/workflow tables
        await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_email_log_lead_id ON email_log (lead_id)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_email_log_tracking_id ON email_log (tracking_id)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_enrollment_lead_id ON sequence_enrollment (lead_id)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_enrollment_sequence_id ON sequence_enrollment (sequence_id)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_enrollment_next_send ON sequence_enrollment (next_send_at)"))
        await conn.execute(text("CREATE INDEX IF NOT EXISTS idx_step_sequence_id ON sequence_step (sequence_id)"))

    # Load email settings from DB and configure the email service
    from sqlalchemy import select as sa_select
    async with AsyncSessionLocal() as db:
        result = await db.execute(sa_select(EmailSettings).limit(1))
        settings = result.scalars().first()
        if settings and settings.configured:
            email_service.configure(
                email_address=settings.email_address,
                app_password=settings.app_password,
                display_name=settings.display_name or "",
                smtp_host=settings.smtp_host or "smtp.gmail.com",
                smtp_port=settings.smtp_port or 587,
                daily_limit=settings.daily_send_limit or 50,
            )
            logger.info(f"Email service configured for {settings.email_address}")
        else:
            logger.info("Email service not configured yet")

    # Shared aiohttp session for Ollama calls
    app.state.http_session = aiohttp.ClientSession()

    # Start background email queue scheduler (every 5 min)
    start_scheduler()

    yield

    # -- shutdown --
    stop_scheduler()
    await app.state.http_session.close()
    await engine.dispose()


app = FastAPI(title="OpenOutreach API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(email_router)
app.include_router(settings_router)
app.include_router(workflow_router)
app.include_router(scheduler_router)
app.include_router(scraper_router)
app.include_router(health_router)


# ── Pydantic Schemas ──────────────────────────────────────────────────

class LeadResponse(BaseModel):
    id: int
    first_name: str
    last_name: str
    title: Optional[str] = None
    email: str
    phone: str
    mobile: str
    city_name: str
    company_name: str
    website: str
    description: Optional[str] = None
    disqualified: bool
    creation_date: Optional[str] = None
    update_date: Optional[str] = None
    company_id: Optional[int] = None
    district: str = ""
    region: str = ""
    linkedin_data: Optional[dict] = None
    stage: Optional[str] = None
    deal_id: Optional[int] = None

    model_config = {"from_attributes": True}


class CompanyResponse(BaseModel):
    id: int
    full_name: str
    website: str
    phone: str
    city_name: str
    email: str
    active: bool
    description: Optional[str] = None
    lead_count: int = 0

    model_config = {"from_attributes": True}


class DealResponse(BaseModel):
    id: int
    name: str
    next_step: str
    stage_name: Optional[str] = None
    stage_id: Optional[int] = None
    lead_id: Optional[int] = None
    lead_name: Optional[str] = None
    company_id: Optional[int] = None
    creation_date: Optional[str] = None
    active: bool = True

    model_config = {"from_attributes": True}


class PaginatedResponse(BaseModel):
    items: list
    total: int
    page: int
    page_size: int
    total_pages: int


class ScoreRequest(BaseModel):
    lead_id: int


class MessageRequest(BaseModel):
    lead_id: int
    tone: str = "professional"
    purpose: str = "introduction"


class SearchRequest(BaseModel):
    query: str


class BulkActionRequest(BaseModel):
    lead_ids: list[int] = Field(..., max_length=500)
    action: str  # approve, reject, tag


class LeadUpdateRequest(BaseModel):
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    title: Optional[str] = None
    email: Optional[str] = None
    company_name: Optional[str] = None
    city_name: Optional[str] = None
    disqualified: Optional[bool] = None


class LeadCreateRequest(BaseModel):
    first_name: str
    last_name: str
    email: Optional[str] = None
    title: Optional[str] = None
    company_name: Optional[str] = None
    city_name: Optional[str] = None
    phone: Optional[str] = None
    website: Optional[str] = None
    description: Optional[str] = None


class DealCreateRequest(BaseModel):
    name: str
    lead_id: int
    stage_name: str = "New"
    amount: Optional[float] = None
    next_step: Optional[str] = None


class ActivityCreateRequest(BaseModel):
    lead_id: int
    type: str
    content: str


# ── Helpers ────────────────────────────────────────────────────────────

def sanitize_csv_cell(value: str) -> str:
    """Prefix cell values starting with formula chars to prevent CSV injection."""
    if value and isinstance(value, str) and value[0] in ("=", "+", "-", "@"):
        return f"'{value}"
    return value


def parse_linkedin(desc: str) -> Optional[dict]:
    if not desc:
        return None
    try:
        data = json.loads(desc)
        if isinstance(data, dict) and "url" in data:
            return data
    except (json.JSONDecodeError, TypeError):
        pass
    return None


def lead_to_response(lead: Lead) -> dict:
    linkedin = parse_linkedin(lead.description)
    stage = None
    deal_id = None
    if lead.deals:
        deal = lead.deals[0]
        if deal.stage:
            stage = deal.stage.name
        deal_id = deal.id

    return {
        "id": lead.id,
        "first_name": lead.first_name or "",
        "last_name": lead.last_name or "",
        "title": lead.title or (linkedin.get("headline") if linkedin else None),
        "email": lead.email or "",
        "phone": lead.phone or "",
        "mobile": lead.mobile or "",
        "city_name": lead.city_name or "",
        "company_name": lead.company_name or "",
        "website": lead.website or "",
        "description": lead.description,
        "disqualified": lead.disqualified or False,
        "creation_date": str(lead.creation_date) if lead.creation_date else None,
        "update_date": str(lead.update_date) if lead.update_date else None,
        "company_id": lead.company_id,
        "district": lead.district or "",
        "region": lead.region or "",
        "linkedin_data": linkedin,
        "stage": stage,
        "deal_id": deal_id,
    }


async def call_ollama(prompt: str, system: str = "", *, app_state) -> str:
    payload = {
        "model": OLLAMA_MODEL,
        "prompt": prompt,
        "system": system,
        "stream": False,
    }
    try:
        async with app_state.http_session.post(
            f"{OLLAMA_URL}/api/generate",
            json=payload,
            timeout=aiohttp.ClientTimeout(total=120),
        ) as resp:
            if resp.status != 200:
                error_text = await resp.text()
                raise HTTPException(status_code=502, detail=f"Ollama error: {error_text}")
            result = await resp.json()
            return result.get("response", "")
    except aiohttp.ClientError as e:
        raise HTTPException(status_code=502, detail=f"Cannot reach Ollama: {str(e)}")


# ── Health ─────────────────────────────────────────────────────────────

@app.get("/api/health")
async def health_check():
    """Health check — also probes Ollama reachability."""
    ollama_ok = False
    try:
        async with app.state.http_session.get(
            OLLAMA_URL,
            timeout=aiohttp.ClientTimeout(total=5),
        ) as resp:
            ollama_ok = resp.status == 200
    except Exception:
        pass
    return {"status": "ok", "ollama": ollama_ok}


# ── Stats ──────────────────────────────────────────────────────────────

@app.get("/api/stats")
async def get_stats(db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    total = (await db.execute(sa_select(func.count(Lead.id)))).scalar()
    with_email = (await db.execute(
        sa_select(func.count(Lead.id)).where(Lead.email != "")
    )).scalar()
    disqualified = (await db.execute(
        sa_select(func.count(Lead.id)).where(Lead.disqualified == True)
    )).scalar()
    total_companies = (await db.execute(sa_select(func.count(Company.id)))).scalar()
    total_deals = (await db.execute(sa_select(func.count(Deal.id)))).scalar()

    # Stage breakdown via deals
    stage_query = await db.execute(
        text("""
            SELECT s.name, COUNT(d.id)
            FROM crm_deal d
            JOIN crm_stage s ON d.stage_id = s.id
            GROUP BY s.name
        """)
    )
    stages = {row[0]: row[1] for row in stage_query.fetchall()}

    # Top companies by lead count
    top_companies_q = await db.execute(
        text("""
            SELECT company_name, COUNT(*) as cnt
            FROM crm_lead
            WHERE company_name != ''
            GROUP BY company_name
            ORDER BY cnt DESC
            LIMIT 10
        """)
    )
    top_companies = [{"name": row[0], "count": row[1]} for row in top_companies_q.fetchall()]

    # Top locations
    top_locations_q = await db.execute(
        text("""
            SELECT city_name, COUNT(*) as cnt
            FROM crm_lead
            WHERE city_name != ''
            GROUP BY city_name
            ORDER BY cnt DESC
            LIMIT 10
        """)
    )
    top_locations = [{"name": row[0], "count": row[1]} for row in top_locations_q.fetchall()]

    # Leads over time (by month)
    leads_over_time_q = await db.execute(
        text("""
            SELECT strftime('%Y-%m', creation_date) as month, COUNT(*) as cnt
            FROM crm_lead
            GROUP BY month
            ORDER BY month
        """)
    )
    leads_over_time = [{"month": row[0], "count": row[1]} for row in leads_over_time_q.fetchall()]

    return {
        "total_leads": total,
        "with_email": with_email,
        "disqualified": disqualified,
        "active": total - disqualified,
        "total_companies": total_companies,
        "total_deals": total_deals,
        "stages": stages,
        "top_companies": top_companies,
        "top_locations": top_locations,
        "leads_over_time": leads_over_time,
    }


# ── Leads CRUD ─────────────────────────────────────────────────────────

@app.get("/api/leads")
async def get_leads(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    search: str = Query("", description="Search across name, email, company, title"),
    company: str = Query("", description="Filter by company name"),
    city: str = Query("", description="Filter by city"),
    has_email: Optional[bool] = Query(None),
    disqualified: Optional[bool] = Query(None),
    stage: str = Query("", description="Filter by deal stage"),
    sort_by: str = Query("id", description="Sort field"),
    sort_dir: str = Query("desc", description="asc or desc"),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    query = sa_select(Lead).options(
        selectinload(Lead.deals).selectinload(Deal.stage),
        selectinload(Lead.company),
    )

    # Search
    if search:
        s = f"%{search}%"
        query = query.where(
            or_(
                Lead.first_name.ilike(s),
                Lead.last_name.ilike(s),
                Lead.email.ilike(s),
                Lead.company_name.ilike(s),
                Lead.title.ilike(s),
                Lead.city_name.ilike(s),
            )
        )

    # Filters
    if company:
        query = query.where(Lead.company_name.ilike(f"%{company}%"))
    if city:
        query = query.where(Lead.city_name.ilike(f"%{city}%"))
    if has_email is True:
        query = query.where(Lead.email != "")
    elif has_email is False:
        query = query.where(Lead.email == "")
    if disqualified is not None:
        query = query.where(Lead.disqualified == disqualified)

    # Stage filter via deal join
    if stage:
        query = query.join(Deal, Lead.id == Deal.lead_id).join(Stage, Deal.stage_id == Stage.id).where(Stage.name == stage)

    # Count
    count_q = sa_select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_q)).scalar()

    # Sort — validate against whitelist
    if sort_by not in ALLOWED_SORT_FIELDS:
        sort_by = "id"
    sort_column = getattr(Lead, sort_by, Lead.id)
    if sort_dir == "asc":
        query = query.order_by(sort_column.asc())
    else:
        query = query.order_by(sort_column.desc())

    # Paginate
    query = query.offset((page - 1) * page_size).limit(page_size)
    result = await db.execute(query)
    leads = result.scalars().unique().all()

    return {
        "items": [lead_to_response(l) for l in leads],
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
    }


@app.get("/api/leads/{lead_id}")
async def get_lead(lead_id: int, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    query = sa_select(Lead).options(
        selectinload(Lead.deals).selectinload(Deal.stage),
        selectinload(Lead.company),
    ).where(Lead.id == lead_id)
    result = await db.execute(query)
    lead = result.scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    return lead_to_response(lead)


@app.post("/api/leads")
async def create_lead(body: LeadCreateRequest, db: AsyncSession = Depends(get_db)):
    lead = Lead(
        first_name=body.first_name,
        last_name=body.last_name,
        middle_name="",
        email=body.email or "",
        secondary_email="",
        title=body.title or "",
        company_name=body.company_name or "",
        city_name=body.city_name or "",
        phone=body.phone or "",
        other_phone="",
        mobile="",
        website=body.website or "",
        description=body.description or "",
        company_phone="",
        company_email="",
        company_address="",
        address="",
        token="",
        district="",
        region="",
        massmail=False,
        disqualified=False,
        creation_date=datetime.now(),
        update_date=datetime.now(),
    )
    db.add(lead)
    await db.commit()
    await db.refresh(lead)
    return lead_to_response(lead)


@app.post("/api/leads/import")
async def import_leads_csv(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    """Import leads from a CSV file upload."""
    contents = await file.read()
    decoded = contents.decode("utf-8-sig")
    reader = csv.DictReader(io.StringIO(decoded))

    count = 0
    for row in reader:
        lead = Lead(
            first_name=row.get("first_name", "").strip(),
            last_name=row.get("last_name", "").strip(),
            middle_name="",
            email=row.get("email", "").strip(),
            secondary_email="",
            title=row.get("title", "").strip(),
            company_name=row.get("company_name", "").strip(),
            city_name=row.get("city_name", "").strip(),
            phone=row.get("phone", "").strip(),
            other_phone="",
            mobile="",
            website=row.get("website", "").strip(),
            description="",
            company_phone="",
            company_email="",
            company_address="",
            address="",
            token="",
            district="",
            region="",
            massmail=False,
            disqualified=False,
            creation_date=datetime.now(),
            update_date=datetime.now(),
        )
        db.add(lead)
        count += 1

    await db.commit()
    return {"status": "ok", "imported": count}


@app.patch("/api/leads/{lead_id}")
async def update_lead(lead_id: int, body: LeadUpdateRequest, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    result = await db.execute(sa_select(Lead).where(Lead.id == lead_id))
    lead = result.scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    update_data = body.model_dump(exclude_unset=True)
    for key, value in update_data.items():
        setattr(lead, key, value)

    lead.update_date = datetime.now()

    await db.commit()
    await db.refresh(lead)
    return {"status": "updated", "id": lead_id}


@app.post("/api/leads/bulk")
async def bulk_action(body: BulkActionRequest, db: AsyncSession = Depends(get_db)):
    if body.action == "approve":
        await db.execute(
            update(Lead).where(Lead.id.in_(body.lead_ids)).values(disqualified=False)
        )
    elif body.action == "reject":
        await db.execute(
            update(Lead).where(Lead.id.in_(body.lead_ids)).values(disqualified=True)
        )
    else:
        raise HTTPException(status_code=400, detail=f"Unknown action: {body.action}")

    await db.commit()
    return {"status": "ok", "affected": len(body.lead_ids)}


# ── Companies ──────────────────────────────────────────────────────────

@app.get("/api/companies")
async def get_companies(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    search: str = Query(""),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select as sa_select

    query = sa_select(
        Company,
        func.count(Lead.id).label("lead_count"),
    ).outerjoin(Lead, Company.id == Lead.company_id).group_by(Company.id)

    if search:
        s = f"%{search}%"
        query = query.where(
            or_(
                Company.full_name.ilike(s),
                Company.website.ilike(s),
                Company.city_name.ilike(s),
            )
        )

    count_subq = sa_select(func.count()).select_from(
        sa_select(Company.id).outerjoin(Lead, Company.id == Lead.company_id).group_by(Company.id).subquery()
    )
    if search:
        s = f"%{search}%"
        count_subq = sa_select(func.count()).select_from(
            sa_select(Company.id).where(
                or_(Company.full_name.ilike(s), Company.website.ilike(s), Company.city_name.ilike(s))
            ).subquery()
        )
    total = (await db.execute(count_subq)).scalar()

    query = query.order_by(func.count(Lead.id).desc())
    query = query.offset((page - 1) * page_size).limit(page_size)

    result = await db.execute(query)
    rows = result.all()

    items = []
    for company, lead_count in rows:
        items.append({
            "id": company.id,
            "full_name": company.full_name or "",
            "website": company.website or "",
            "phone": company.phone or "",
            "city_name": company.city_name or "",
            "email": company.email or "",
            "active": company.active,
            "description": company.description,
            "lead_count": lead_count,
        })

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
    }


@app.get("/api/companies/{company_id}")
async def get_company_detail(
    company_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    """Return company info plus its associated leads (paginated)."""
    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    # Fetch company
    company_result = await db.execute(sa_select(Company).where(Company.id == company_id))
    company = company_result.scalars().first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found")

    # Count leads for this company
    lead_count = (await db.execute(
        sa_select(func.count(Lead.id)).where(Lead.company_id == company_id)
    )).scalar()

    # Paginated leads
    leads_q = (
        sa_select(Lead)
        .options(
            selectinload(Lead.deals).selectinload(Deal.stage),
        )
        .where(Lead.company_id == company_id)
        .order_by(Lead.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    )
    leads_result = await db.execute(leads_q)
    leads = leads_result.scalars().unique().all()

    return {
        "id": company.id,
        "full_name": company.full_name or "",
        "website": company.website or "",
        "phone": company.phone or "",
        "city_name": company.city_name or "",
        "email": company.email or "",
        "active": company.active,
        "description": company.description,
        "lead_count": lead_count,
        "leads": {
            "items": [lead_to_response(l) for l in leads],
            "total": lead_count,
            "page": page,
            "page_size": page_size,
            "total_pages": (lead_count + page_size - 1) // page_size,
        },
    }


# ── Deals / Pipeline ──────────────────────────────────────────────────

@app.get("/api/deals")
async def get_deals(
    stage: str = Query(""),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    query = sa_select(Deal).options(
        selectinload(Deal.stage),
        selectinload(Deal.lead),
    )

    if stage:
        query = query.join(Stage, Deal.stage_id == Stage.id).where(Stage.name == stage)

    count_q = sa_select(func.count()).select_from(query.subquery())
    total = (await db.execute(count_q)).scalar()

    query = query.order_by(Deal.creation_date.desc())
    query = query.offset((page - 1) * page_size).limit(page_size)

    result = await db.execute(query)
    deals = result.scalars().unique().all()

    items = []
    for d in deals:
        items.append({
            "id": d.id,
            "name": d.name or "",
            "next_step": d.next_step or "",
            "stage_name": d.stage.name if d.stage else None,
            "stage_id": d.stage_id,
            "lead_id": d.lead_id,
            "lead_name": f"{d.lead.first_name} {d.lead.last_name}" if d.lead else None,
            "company_id": d.company_id,
            "creation_date": str(d.creation_date) if d.creation_date else None,
            "active": d.active,
        })

    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
    }


@app.post("/api/deals")
async def create_deal(body: DealCreateRequest, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    # Validate lead exists
    lead = (await db.execute(sa_select(Lead).where(Lead.id == body.lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Look up stage by name
    stage = (await db.execute(
        sa_select(Stage).where(Stage.name == body.stage_name).limit(1)
    )).scalars().first()
    if not stage:
        raise HTTPException(status_code=404, detail=f"Stage '{body.stage_name}' not found")

    deal = Deal(
        name=body.name,
        lead_id=body.lead_id,
        stage_id=stage.id,
        company_id=lead.company_id,
        amount=body.amount,
        next_step=body.next_step or "",
        next_step_date=datetime.now().date(),
        description="",
        workflow="",
        stages_dates="",
        ticket="",
        relevant=True,
        active=True,
        important=False,
        is_new=True,
        remind_me=False,
        creation_date=datetime.now(),
        update_date=datetime.now(),
    )
    db.add(deal)
    await db.commit()
    await db.refresh(deal)

    return {
        "id": deal.id,
        "name": deal.name,
        "next_step": deal.next_step or "",
        "stage_name": body.stage_name,
        "stage_id": deal.stage_id,
        "lead_id": deal.lead_id,
        "lead_name": f"{lead.first_name} {lead.last_name}",
        "company_id": deal.company_id,
        "creation_date": str(deal.creation_date) if deal.creation_date else None,
        "active": deal.active,
    }


@app.get("/api/pipeline")
async def get_pipeline(db: AsyncSession = Depends(get_db)):
    """Get all deals grouped by stage for kanban view."""
    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    # Query distinct stage names from Stage table instead of hardcoding
    stage_rows = (await db.execute(
        sa_select(Stage.name).distinct().order_by(Stage.index_number)
    )).scalars().all()

    result = await db.execute(
        sa_select(Deal).options(
            selectinload(Deal.stage),
            selectinload(Deal.lead),
        ).order_by(Deal.creation_date.desc())
    )
    deals = result.scalars().unique().all()

    pipeline = {name: [] for name in stage_rows}
    for d in deals:
        stage_name = d.stage.name if d.stage else None
        if stage_name not in pipeline:
            continue
        pipeline[stage_name].append({
            "id": d.id,
            "name": d.name or "",
            "next_step": d.next_step or "",
            "lead_id": d.lead_id,
            "lead_name": f"{d.lead.first_name} {d.lead.last_name}" if d.lead else None,
            "lead_title": d.lead.title if d.lead else None,
            "lead_company": d.lead.company_name if d.lead else None,
            "creation_date": str(d.creation_date) if d.creation_date else None,
        })

    return pipeline


@app.patch("/api/deals/{deal_id}/stage")
async def update_deal_stage(deal_id: int, stage_name: str = Query(...), db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    deal = (await db.execute(sa_select(Deal).where(Deal.id == deal_id))).scalars().first()
    if not deal:
        raise HTTPException(status_code=404, detail="Deal not found")

    stage = (await db.execute(
        sa_select(Stage).where(Stage.name == stage_name).limit(1)
    )).scalars().first()
    if not stage:
        raise HTTPException(status_code=404, detail=f"Stage '{stage_name}' not found")

    deal.stage_id = stage.id
    await db.commit()
    return {"status": "updated", "deal_id": deal_id, "new_stage": stage_name}


# ── Activities ─────────────────────────────────────────────────────────

@app.get("/api/activities")
async def get_activities(
    lead_id: int = Query(..., description="Lead ID to fetch activities for"),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select as sa_select

    query = (
        sa_select(Activity)
        .where(Activity.lead_id == lead_id)
        .order_by(Activity.created_at.desc())
    )
    result = await db.execute(query)
    activities = result.scalars().all()

    return [
        {
            "id": a.id,
            "lead_id": a.lead_id,
            "type": a.type,
            "content": a.content,
            "created_at": str(a.created_at) if a.created_at else None,
        }
        for a in activities
    ]


@app.post("/api/activities")
async def create_activity(body: ActivityCreateRequest, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    if body.type not in ALLOWED_ACTIVITY_TYPES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid activity type '{body.type}'. Must be one of: {', '.join(sorted(ALLOWED_ACTIVITY_TYPES))}",
        )

    # Verify lead exists
    lead = (await db.execute(sa_select(Lead).where(Lead.id == body.lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    activity = Activity(
        lead_id=body.lead_id,
        type=body.type,
        content=body.content,
    )
    db.add(activity)
    await db.commit()
    await db.refresh(activity)

    return {
        "id": activity.id,
        "lead_id": activity.lead_id,
        "type": activity.type,
        "content": activity.content,
        "created_at": str(activity.created_at) if activity.created_at else None,
    }


# ── Facets ─────────────────────────────────────────────────────────────

@app.get("/api/facets")
async def get_facets(db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    companies_q = await db.execute(
        text("SELECT DISTINCT company_name FROM crm_lead WHERE company_name != '' ORDER BY company_name LIMIT 100")
    )
    cities_q = await db.execute(
        text("SELECT DISTINCT city_name FROM crm_lead WHERE city_name != '' ORDER BY city_name LIMIT 100")
    )

    # Query Stage table for distinct stage names instead of hardcoding
    stage_rows = (await db.execute(
        sa_select(Stage.name).distinct().order_by(Stage.index_number)
    )).scalars().all()

    return {
        "companies": [r[0] for r in companies_q.fetchall()],
        "cities": [r[0] for r in cities_q.fetchall()],
        "stages": list(stage_rows),
    }


# ── Export ─────────────────────────────────────────────────────────────

@app.get("/api/export/leads")
async def export_leads(
    format: str = Query("csv"),
    search: str = Query(""),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select as sa_select

    query = sa_select(Lead)
    if search:
        s = f"%{search}%"
        query = query.where(
            or_(
                Lead.first_name.ilike(s),
                Lead.last_name.ilike(s),
                Lead.email.ilike(s),
                Lead.company_name.ilike(s),
            )
        )
    query = query.order_by(Lead.id).limit(10000)
    result = await db.execute(query)
    leads = result.scalars().all()

    if format == "json":
        data = [
            {
                "id": l.id, "first_name": l.first_name, "last_name": l.last_name,
                "email": l.email, "title": l.title, "company_name": l.company_name,
                "city_name": l.city_name, "website": l.website,
            }
            for l in leads
        ]
        return data

    # CSV — with cell sanitization
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["id", "first_name", "last_name", "email", "title", "company_name", "city_name", "website"])
    for l in leads:
        writer.writerow([
            l.id,
            sanitize_csv_cell(l.first_name or ""),
            sanitize_csv_cell(l.last_name or ""),
            sanitize_csv_cell(l.email or ""),
            sanitize_csv_cell(l.title or ""),
            sanitize_csv_cell(l.company_name or ""),
            sanitize_csv_cell(l.city_name or ""),
            sanitize_csv_cell(l.website or ""),
        ])

    output.seek(0)
    return StreamingResponse(
        iter([output.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=leads.csv"},
    )


# ── AI Endpoints ───────────────────────────────────────────────────────

@app.post("/api/ai/score-lead")
async def score_lead(body: ScoreRequest, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    lead = (await db.execute(sa_select(Lead).where(Lead.id == body.lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    linkedin = parse_linkedin(lead.description)
    profile_summary = ""
    if linkedin:
        positions = linkedin.get("positions", [])
        pos_text = "; ".join(
            f"{p.get('title', '')} at {p.get('company_name', '')}" for p in positions[:3]
        )
        profile_summary = f"""
LinkedIn: {linkedin.get('headline', '')}
Summary: {(linkedin.get('summary', '') or '')[:500]}
Positions: {pos_text}
Education: {', '.join(e.get('school_name', '') for e in linkedin.get('educations', []))}
"""

    prompt = f"""Analyze this lead and provide a score from 0-100 indicating how valuable they are as a sales prospect.

Name: {lead.first_name} {lead.last_name}
Title: {lead.title or 'N/A'}
Company: {lead.company_name}
Email: {lead.email or 'No email'}
Location: {lead.city_name}
{profile_summary}

Respond ONLY with valid JSON in this exact format:
{{"score": <number 0-100>, "reasoning": "<2-3 sentences explaining the score>", "signals": ["<signal1>", "<signal2>", "<signal3>"]}}"""

    system = "You are a B2B sales intelligence analyst. Score leads based on seniority, company size/relevance, engagement potential, and completeness of profile. Respond only with JSON."

    response = await call_ollama(prompt, system, app_state=app.state)

    try:
        # Try to extract JSON from response
        start = response.find("{")
        end = response.rfind("}") + 1
        if start >= 0 and end > start:
            result = json.loads(response[start:end])
            return result
    except json.JSONDecodeError:
        pass

    return {"score": 50, "reasoning": response[:500], "signals": ["AI analysis complete"]}


@app.post("/api/ai/draft-message")
async def draft_message(body: MessageRequest, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    lead = (await db.execute(sa_select(Lead).where(Lead.id == body.lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    linkedin = parse_linkedin(lead.description)
    context = ""
    if linkedin:
        context = f"""
LinkedIn headline: {linkedin.get('headline', '')}
Summary: {(linkedin.get('summary', '') or '')[:300]}
Current role: {linkedin.get('positions', [{}])[0].get('title', '')} at {linkedin.get('positions', [{}])[0].get('company_name', '')}
"""

    prompt = f"""Draft a {body.tone} outreach message for {body.purpose}.

Recipient:
- Name: {lead.first_name} {lead.last_name}
- Title: {lead.title or 'Professional'}
- Company: {lead.company_name}
- Location: {lead.city_name}
{context}

Write a concise, personalized message (3-5 sentences). Reference something specific about their background. Include a clear call to action. Do not use generic templates."""

    system = "You are an expert sales development representative crafting personalized outreach messages. Be concise, genuine, and value-driven."

    response = await call_ollama(prompt, system, app_state=app.state)
    return {"message": response, "lead_id": body.lead_id, "tone": body.tone, "purpose": body.purpose}


@app.post("/api/ai/similar-leads")
async def similar_leads(body: ScoreRequest, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select

    lead = (await db.execute(sa_select(Lead).where(Lead.id == body.lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")

    # Find leads with similar title or company
    similar_q = sa_select(Lead).where(
        Lead.id != lead.id,
        or_(
            Lead.title.ilike(f"%{(lead.title or '').split()[0] if lead.title else 'x'}%"),
            Lead.company_name == lead.company_name,
            Lead.city_name == lead.city_name,
        ),
    ).limit(10)

    result = await db.execute(similar_q)
    similar = result.scalars().all()

    return {
        "source_lead": {"id": lead.id, "name": f"{lead.first_name} {lead.last_name}"},
        "similar": [
            {
                "id": s.id,
                "name": f"{s.first_name} {s.last_name}",
                "title": s.title,
                "company": s.company_name,
                "city": s.city_name,
                "email": s.email,
            }
            for s in similar
        ],
    }


@app.post("/api/ai/search")
async def ai_search(body: SearchRequest, db: AsyncSession = Depends(get_db)):
    prompt = f"""Convert this natural language search query into SQL WHERE clause conditions for a leads table.

Table columns: first_name, last_name, title, email, company_name, city_name, disqualified (boolean)

Query: "{body.query}"

Respond ONLY with valid JSON:
{{"conditions": [{{"field": "<column>", "operator": "<like|eq|neq>", "value": "<value>"}}], "explanation": "<brief explanation>"}}"""

    system = "You are a SQL query builder. Convert natural language to structured filters. Use LIKE for partial matches. Respond only with JSON."

    response = await call_ollama(prompt, system, app_state=app.state)

    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    # Try to parse AI response and build query
    query = sa_select(Lead).options(
        selectinload(Lead.deals).selectinload(Deal.stage),
    )

    try:
        start = response.find("{")
        end = response.rfind("}") + 1
        if start >= 0 and end > start:
            parsed = json.loads(response[start:end])
            conditions = parsed.get("conditions", [])
            for cond in conditions:
                field = cond.get("field", "")
                col = getattr(Lead, field, None)
                if col is None:
                    continue
                op = cond.get("operator", "like")
                val = cond.get("value", "")
                if op == "like":
                    query = query.where(col.ilike(f"%{val}%"))
                elif op == "eq":
                    query = query.where(col == val)
                elif op == "neq":
                    query = query.where(col != val)
    except (json.JSONDecodeError, KeyError):
        # Fallback: simple text search
        s = f"%{body.query}%"
        query = query.where(
            or_(
                Lead.first_name.ilike(s),
                Lead.last_name.ilike(s),
                Lead.title.ilike(s),
                Lead.company_name.ilike(s),
                Lead.city_name.ilike(s),
            )
        )

    query = query.limit(50)
    result = await db.execute(query)
    leads = result.scalars().unique().all()

    return {
        "query": body.query,
        "results": [lead_to_response(l) for l in leads],
        "count": len(leads),
    }


# ── Swipe endpoint ─────────────────────────────────────────────────────

@app.get("/api/leads/swipe/next")
async def get_swipe_leads(
    count: int = Query(10, ge=1, le=50),
    db: AsyncSession = Depends(get_db),
):
    """Get next batch of leads for swipe review (non-disqualified, with email)."""
    from sqlalchemy import select as sa_select
    from sqlalchemy.orm import selectinload

    query = sa_select(Lead).options(
        selectinload(Lead.deals).selectinload(Deal.stage),
    ).where(
        Lead.disqualified == False,
        Lead.email != "",
    ).order_by(func.random()).limit(count)

    result = await db.execute(query)
    leads = result.scalars().unique().all()
    return [lead_to_response(l) for l in leads]


@app.post("/api/leads/{lead_id}/approve")
async def approve_lead(lead_id: int, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select
    lead = (await db.execute(sa_select(Lead).where(Lead.id == lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    lead.disqualified = False
    await db.commit()
    return {"status": "approved", "id": lead_id}


@app.post("/api/leads/{lead_id}/reject")
async def reject_lead(lead_id: int, db: AsyncSession = Depends(get_db)):
    from sqlalchemy import select as sa_select
    lead = (await db.execute(sa_select(Lead).where(Lead.id == lead_id))).scalars().first()
    if not lead:
        raise HTTPException(status_code=404, detail="Lead not found")
    lead.disqualified = True
    await db.commit()
    return {"status": "rejected", "id": lead_id}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8600, reload=True)
