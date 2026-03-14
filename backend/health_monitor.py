"""Health monitoring module for the OpenOutreach Docker container."""

import asyncio
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

import aiohttp
import aiosqlite
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

logger = logging.getLogger(__name__)

CONTAINER_NAME = "openoutreach"
COOKIE_PATH = Path(
    "/home/dhawal/.openclaw/workspace/openoutreach-deploy/assets/cookies/dhawal_chheda.json"
)
CRM_DB_PATH = Path(
    "/home/dhawal/.openclaw/workspace/openoutreach-deploy/assets/data/crm.db"
)
OLLAMA_URL = "http://localhost:11434"


# ---------------------------------------------------------------------------
# Pydantic response models
# ---------------------------------------------------------------------------

class ContainerStatus(BaseModel):
    running: bool
    status: str
    uptime: Optional[str] = None
    restart_count: int = 0
    image: Optional[str] = None
    error: Optional[str] = None


class LinkedInSessionStatus(BaseModel):
    valid: bool
    cookie_file_exists: bool
    cookie_count: int = 0
    earliest_expiry: Optional[str] = None
    expired_cookies: int = 0
    error: Optional[str] = None


class ScrapeStats(BaseModel):
    last_hour: int = 0
    last_24h: int = 0
    total: int = 0
    error: Optional[str] = None


class OllamaStatus(BaseModel):
    reachable: bool
    models: list[str] = []
    error: Optional[str] = None


class HealthResponse(BaseModel):
    timestamp: str
    container: ContainerStatus
    linkedin_session: LinkedInSessionStatus
    scrape_stats: ScrapeStats
    ollama: OllamaStatus


class RestartResponse(BaseModel):
    success: bool
    message: str


# ---------------------------------------------------------------------------
# Helper: run a subprocess and return stdout/stderr
# ---------------------------------------------------------------------------

async def _run(cmd: list[str], timeout: float = 30.0) -> tuple[int, str, str]:
    proc = await asyncio.create_subprocess_exec(
        *cmd,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(proc.communicate(), timeout=timeout)
    except asyncio.TimeoutError:
        proc.kill()
        await proc.communicate()
        raise
    return proc.returncode, stdout.decode().strip(), stderr.decode().strip()


# ---------------------------------------------------------------------------
# Core functions
# ---------------------------------------------------------------------------

async def get_container_status() -> ContainerStatus:
    """Check if the openoutreach container is running via ``docker inspect``."""
    try:
        fmt = (
            '{"running":{{.State.Running}},'
            '"status":"{{.State.Status}}",'
            '"started_at":"{{.State.StartedAt}}",'
            '"restart_count":{{.RestartCount}},'
            '"image":"{{.Config.Image}}"}'
        )
        rc, stdout, stderr = await _run(
            ["docker", "inspect", "--format", fmt, CONTAINER_NAME]
        )
        if rc != 0:
            return ContainerStatus(running=False, status="not_found", error=stderr)

        info = json.loads(stdout)
        uptime = None
        if info.get("started_at"):
            try:
                started = datetime.fromisoformat(
                    info["started_at"].replace("Z", "+00:00")
                )
                uptime = str(datetime.now(timezone.utc) - started)
            except (ValueError, TypeError):
                pass

        return ContainerStatus(
            running=info.get("running", False),
            status=info.get("status", "unknown"),
            uptime=uptime,
            restart_count=info.get("restart_count", 0),
            image=info.get("image"),
        )
    except asyncio.TimeoutError:
        return ContainerStatus(running=False, status="timeout", error="docker inspect timed out")
    except Exception as exc:
        return ContainerStatus(running=False, status="error", error=str(exc))


async def get_linkedin_session_status() -> LinkedInSessionStatus:
    """Read the LinkedIn cookie JSON file and check expiry timestamps."""
    if not COOKIE_PATH.exists():
        return LinkedInSessionStatus(valid=False, cookie_file_exists=False)

    try:
        raw = COOKIE_PATH.read_text()
        data = json.loads(raw)

        # Playwright storage state format: {"cookies": [...], "origins": [...]}
        if isinstance(data, dict) and "cookies" in data:
            cookies = data["cookies"]
        elif isinstance(data, list):
            cookies = data
        else:
            return LinkedInSessionStatus(
                valid=False,
                cookie_file_exists=True,
                error="Unrecognized cookie file format",
            )

        now_ts = datetime.now(timezone.utc).timestamp()
        expired = 0
        earliest_expiry: Optional[float] = None

        for cookie in cookies:
            expiry = cookie.get("expirationDate") or cookie.get("expiry")
            if expiry is not None:
                expiry = float(expiry)
                if expiry < now_ts:
                    expired += 1
                if earliest_expiry is None or expiry < earliest_expiry:
                    earliest_expiry = expiry

        earliest_str = None
        if earliest_expiry is not None:
            earliest_str = datetime.fromtimestamp(
                earliest_expiry, tz=timezone.utc
            ).isoformat()

        return LinkedInSessionStatus(
            valid=expired == 0 and len(cookies) > 0,
            cookie_file_exists=True,
            cookie_count=len(cookies),
            earliest_expiry=earliest_str,
            expired_cookies=expired,
        )
    except Exception as exc:
        return LinkedInSessionStatus(
            valid=False, cookie_file_exists=True, error=str(exc)
        )


async def get_scrape_stats() -> ScrapeStats:
    """Query the CRM database for lead counts (last hour, last 24h, total)."""
    if not CRM_DB_PATH.exists():
        return ScrapeStats(error="Database file not found")

    try:
        async with aiosqlite.connect(str(CRM_DB_PATH)) as db:
            row = await db.execute_fetchall(
                """
                SELECT
                    COALESCE(SUM(CASE
                        WHEN creation_date >= datetime('now', '-1 hour') THEN 1 ELSE 0
                    END), 0) AS last_hour,
                    COALESCE(SUM(CASE
                        WHEN creation_date >= datetime('now', '-24 hours') THEN 1 ELSE 0
                    END), 0) AS last_24h,
                    COUNT(*) AS total
                FROM crm_lead
                """
            )
            if row:
                return ScrapeStats(
                    last_hour=row[0][0],
                    last_24h=row[0][1],
                    total=row[0][2],
                )
            return ScrapeStats()
    except Exception as exc:
        return ScrapeStats(error=str(exc))


async def get_ollama_status() -> OllamaStatus:
    """Check whether Ollama is reachable and list loaded models."""
    try:
        async with aiohttp.ClientSession() as session:
            async with session.get(
                f"{OLLAMA_URL}/api/tags", timeout=aiohttp.ClientTimeout(total=5)
            ) as resp:
                if resp.status != 200:
                    return OllamaStatus(
                        reachable=False,
                        error=f"HTTP {resp.status}",
                    )
                data = await resp.json()
                models = [m["name"] for m in data.get("models", [])]
                return OllamaStatus(reachable=True, models=models)
    except Exception as exc:
        return OllamaStatus(reachable=False, error=str(exc))


async def restart_container() -> RestartResponse:
    """Restart the openoutreach Docker container."""
    try:
        rc, stdout, stderr = await _run(
            ["docker", "restart", CONTAINER_NAME], timeout=60.0
        )
        if rc == 0:
            return RestartResponse(success=True, message=f"Container restarted: {stdout}")
        return RestartResponse(success=False, message=stderr or "Unknown error")
    except asyncio.TimeoutError:
        return RestartResponse(success=False, message="docker restart timed out")
    except Exception as exc:
        return RestartResponse(success=False, message=str(exc))


async def get_container_logs(lines: int = 100) -> str:
    """Return the last N lines from the container logs."""
    try:
        rc, stdout, stderr = await _run(
            ["docker", "logs", "--tail", str(lines), CONTAINER_NAME],
            timeout=15.0,
        )
        if rc != 0:
            return stderr or "Failed to fetch logs"
        # docker logs writes to both stdout and stderr; combine them
        return stdout or stderr
    except asyncio.TimeoutError:
        return "docker logs timed out"
    except Exception as exc:
        return str(exc)


# ---------------------------------------------------------------------------
# FastAPI router
# ---------------------------------------------------------------------------

router = APIRouter(prefix="/api/health", tags=["health"])


@router.get("/openoutreach", response_model=HealthResponse)
async def health_check():
    """Combined health status of the OpenOutreach stack."""
    container, session, stats, ollama = await asyncio.gather(
        get_container_status(),
        get_linkedin_session_status(),
        get_scrape_stats(),
        get_ollama_status(),
    )
    return HealthResponse(
        timestamp=datetime.now(timezone.utc).isoformat(),
        container=container,
        linkedin_session=session,
        scrape_stats=stats,
        ollama=ollama,
    )


@router.post("/restart", response_model=RestartResponse)
async def restart():
    """Restart the openoutreach Docker container."""
    result = await restart_container()
    if not result.success:
        raise HTTPException(status_code=500, detail=result.message)
    return result
