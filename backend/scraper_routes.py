"""FastAPI router for scraper monitoring and control.

Interfaces with the OpenOutreach Docker container and its SQLite DB
at a separate path from the main app database.
"""

import asyncio
import json
import logging
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/scraper", tags=["scraper"])

SCRAPER_DB_PATH = (
    "/home/dhawal/.openclaw/workspace/openoutreach-deploy/assets/data/crm.db"
)
CONTAINER_NAME = "openoutreach"


# ---------------------------------------------------------------------------
# Pydantic response models
# ---------------------------------------------------------------------------

class CampaignInfo(BaseModel):
    id: int
    name: str
    department_id: Optional[int] = None


class ContainerStatus(BaseModel):
    running: bool
    state: str
    started_at: Optional[str] = None
    image: Optional[str] = None
    departments: list[CampaignInfo] = []


class LeadCreationStats(BaseModel):
    this_hour: int = 0
    today: int = 0
    last_24h: int = 0
    last_7d: int = 0


class CampaignBreakdown(BaseModel):
    campaign_id: Optional[int] = None
    campaign_name: Optional[str] = None
    lead_count: int = 0


class DepartmentBreakdown(BaseModel):
    department_id: Optional[int] = None
    department_name: Optional[str] = None
    lead_count: int = 0


class KeywordBreakdown(BaseModel):
    keyword_id: Optional[int] = None
    keyword: Optional[str] = None
    lead_count: int = 0


class DealStageCount(BaseModel):
    stage_name: str
    count: int = 0


class ScraperStats(BaseModel):
    lead_creation: LeadCreationStats
    by_campaign: list[CampaignBreakdown] = []
    by_department: list[DepartmentBreakdown] = []
    by_keyword: list[KeywordBreakdown] = []
    deal_stages: list[DealStageCount] = []


class RestartResponse(BaseModel):
    restarted: bool
    status: ContainerStatus


class LogsResponse(BaseModel):
    lines: list[str]
    count: int


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

async def _run_cmd(*args: str, timeout: float = 30.0) -> tuple[int, str, str]:
    """Run a subprocess and return (returncode, stdout, stderr)."""
    proc = await asyncio.create_subprocess_exec(
        *args,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        proc.kill()
        raise HTTPException(status_code=504, detail="Command timed out")
    return proc.returncode, stdout.decode(), stderr.decode()


async def _get_container_status() -> dict:
    """Return parsed container inspect data or a not-running stub."""
    rc, stdout, stderr = await _run_cmd("docker", "inspect", CONTAINER_NAME)
    if rc != 0:
        return {"running": False, "state": "not_found"}
    try:
        info = json.loads(stdout)
        if not info:
            return {"running": False, "state": "not_found"}
        container = info[0]
        state = container.get("State", {})
        return {
            "running": state.get("Running", False),
            "state": state.get("Status", "unknown"),
            "started_at": state.get("StartedAt"),
            "image": container.get("Config", {}).get("Image"),
        }
    except (json.JSONDecodeError, IndexError):
        return {"running": False, "state": "error"}


def _query_db(sql: str, params: tuple = ()) -> list[tuple]:
    """Run a read-only query against the scraper DB synchronously."""
    conn = sqlite3.connect(SCRAPER_DB_PATH)
    try:
        rows = conn.execute(sql, params).fetchall()
        return rows
    finally:
        conn.close()


async def _async_query(sql: str, params: tuple = ()) -> list[tuple]:
    """Run a DB query in a thread pool to avoid blocking the event loop."""
    loop = asyncio.get_event_loop()
    return await loop.run_in_executor(None, _query_db, sql, params)


# ---------------------------------------------------------------------------
# Endpoints
# ---------------------------------------------------------------------------

@router.get("/status", response_model=ContainerStatus)
async def scraper_status():
    """Container running status, active campaigns, current state."""
    container_info = await _get_container_status()

    departments: list[CampaignInfo] = []
    try:
        rows = await _async_query(
            """SELECT cd.group_ptr_id AS id, ag.name
               FROM common_department cd
               JOIN auth_group ag ON ag.id = cd.group_ptr_id"""
        )
        departments = [CampaignInfo(id=r[0], name=r[1]) for r in rows]
    except Exception as exc:
        logger.warning("Could not query departments: %s", exc)

    return ContainerStatus(
        running=container_info["running"],
        state=container_info["state"],
        started_at=container_info.get("started_at"),
        image=container_info.get("image"),
        departments=departments,
    )


@router.get("/stats", response_model=ScraperStats)
async def scraper_stats():
    """Scraping statistics: lead creation rates, breakdowns, deal stages."""
    now = datetime.now(timezone.utc)
    # Use SQLite-compatible naive datetime format (no T separator, no timezone)
    fmt = "%Y-%m-%d %H:%M:%S"
    hour_ago = (now - timedelta(hours=1)).strftime(fmt)
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0).strftime(fmt)
    day_ago = (now - timedelta(hours=24)).strftime(fmt)
    week_ago = (now - timedelta(days=7)).strftime(fmt)

    try:
        # --- Lead creation counts (single query) ---
        rows = await _async_query("""
            SELECT
                COALESCE(SUM(CASE WHEN creation_date >= ? THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN creation_date >= ? THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN creation_date >= ? THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN creation_date >= ? THEN 1 ELSE 0 END), 0)
            FROM crm_lead
        """, (hour_ago, today_start, day_ago, week_ago))
        row = rows[0] if rows else (0, 0, 0, 0)
        lead_creation = LeadCreationStats(
            this_hour=row[0], today=row[1], last_24h=row[2], last_7d=row[3],
        )

        # --- By department (campaigns) ---
        dept_rows = await _async_query("""
            SELECT cd.group_ptr_id, ag.name, COUNT(cl.id)
            FROM common_department cd
            JOIN auth_group ag ON ag.id = cd.group_ptr_id
            LEFT JOIN crm_lead cl ON cl.department_id = cd.group_ptr_id
            GROUP BY cd.group_ptr_id
            ORDER BY COUNT(cl.id) DESC
        """)
        by_department = [
            DepartmentBreakdown(department_id=r[0], department_name=r[1], lead_count=r[2])
            for r in dept_rows
        ]
        by_campaign: list[CampaignBreakdown] = []

        # --- By keyword (top 20) ---
        kw_rows = await _async_query("""
            SELECT sk.id, sk.keyword, 0
            FROM linkedin_searchkeyword sk
            LIMIT 20
        """)
        by_keyword = [
            KeywordBreakdown(keyword_id=r[0], keyword=r[1], lead_count=r[2])
            for r in kw_rows
        ]

        # --- Deal stages ---
        stage_rows = await _async_query("""
            SELECT s.name, COUNT(d.id)
            FROM crm_stage s
            LEFT JOIN crm_deal d ON d.stage_id = s.id
            GROUP BY s.id
            ORDER BY s.index_number
        """)
        deal_stages = [
            DealStageCount(stage_name=r[0], count=r[1])
            for r in stage_rows
        ]

    except Exception as exc:
        logger.error("Error querying scraper stats: %s", exc)
        raise HTTPException(status_code=500, detail=f"DB query failed: {exc}")

    return ScraperStats(
        lead_creation=lead_creation,
        by_campaign=by_campaign,
        by_department=by_department,
        by_keyword=by_keyword,
        deal_stages=deal_stages,
    )


@router.post("/restart", response_model=RestartResponse)
async def scraper_restart():
    """Restart the OpenOutreach Docker container."""
    rc, stdout, stderr = await _run_cmd(
        "docker", "restart", CONTAINER_NAME, timeout=60.0
    )
    if rc != 0:
        raise HTTPException(
            status_code=500,
            detail=f"docker restart failed: {stderr.strip() or stdout.strip()}",
        )

    status = await scraper_status()
    return RestartResponse(restarted=True, status=status)


@router.get("/logs", response_model=LogsResponse)
async def scraper_logs(lines: int = Query(default=100, ge=1, le=5000)):
    """Tail container logs."""
    rc, stdout, stderr = await _run_cmd(
        "docker", "logs", "--tail", str(lines), CONTAINER_NAME,
        timeout=15.0,
    )
    # Docker sends most log output to stderr for containers
    combined = stdout + stderr
    log_lines = combined.splitlines()
    return LogsResponse(lines=log_lines, count=len(log_lines))
