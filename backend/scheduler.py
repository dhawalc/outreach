"""
Background email queue scheduler for FastAPI.

Runs the email queue processor every 5 minutes via APScheduler,
calling the existing /api/email/process-queue endpoint over HTTP
to avoid import complexity.

Gmail rate limit: max 50 emails/hour.
"""

import logging
from datetime import datetime, timezone
from typing import Any, Dict, Optional

import aiohttp
from apscheduler.schedulers.asyncio import AsyncIOScheduler
from fastapi import APIRouter

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# Module-level state
# ---------------------------------------------------------------------------

_scheduler: Optional[AsyncIOScheduler] = None
_last_run_at: Optional[datetime] = None
_last_run_result: Optional[Dict[str, Any]] = None

PROCESS_QUEUE_URL = "http://localhost:8600/api/email/process-queue"
INTERVAL_MINUTES = 5


# ---------------------------------------------------------------------------
# Core task
# ---------------------------------------------------------------------------

async def _process_email_queue_task() -> None:
    """Call the process-queue endpoint via HTTP POST."""
    global _last_run_at, _last_run_result

    _last_run_at = datetime.now(timezone.utc)
    logger.info("Scheduler: processing email queue at %s", _last_run_at.isoformat())

    try:
        async with aiohttp.ClientSession() as session:
            async with session.post(PROCESS_QUEUE_URL, timeout=aiohttp.ClientTimeout(total=120)) as resp:
                body = await resp.json()
                _last_run_result = {
                    "success": resp.status == 200,
                    "status_code": resp.status,
                    "detail": body,
                }
                if resp.status == 200:
                    logger.info("Scheduler: queue processed — %s", body)
                else:
                    logger.warning("Scheduler: queue processing returned %s — %s", resp.status, body)
    except Exception as exc:
        _last_run_result = {
            "success": False,
            "error": str(exc),
        }
        logger.error("Scheduler: failed to process queue — %s", exc)


# ---------------------------------------------------------------------------
# Lifecycle helpers
# ---------------------------------------------------------------------------

def start_scheduler() -> None:
    """Start the background scheduler. Safe to call multiple times."""
    global _scheduler

    if _scheduler is not None and _scheduler.running:
        logger.info("Scheduler already running — skipping start")
        return

    _scheduler = AsyncIOScheduler()
    _scheduler.add_job(
        _process_email_queue_task,
        trigger="interval",
        minutes=INTERVAL_MINUTES,
        id="email_queue_processor",
        replace_existing=True,
        max_instances=1,
    )
    _scheduler.start()
    logger.info("Email queue scheduler started (every %d min)", INTERVAL_MINUTES)


def stop_scheduler() -> None:
    """Stop the background scheduler if running."""
    global _scheduler

    if _scheduler is not None and _scheduler.running:
        _scheduler.shutdown(wait=False)
        logger.info("Email queue scheduler stopped")
    _scheduler = None


def get_scheduler_status() -> Dict[str, Any]:
    """Return current scheduler status."""
    running = _scheduler is not None and _scheduler.running

    next_run: Optional[str] = None
    if running and _scheduler is not None:
        job = _scheduler.get_job("email_queue_processor")
        if job and job.next_run_time:
            next_run = job.next_run_time.isoformat()

    return {
        "running": running,
        "interval_minutes": INTERVAL_MINUTES,
        "next_run_at": next_run,
        "last_run_at": _last_run_at.isoformat() if _last_run_at else None,
        "last_run_result": _last_run_result,
    }


# ---------------------------------------------------------------------------
# FastAPI router
# ---------------------------------------------------------------------------

router = APIRouter(prefix="/api/scheduler", tags=["scheduler"])


@router.get("/status")
async def scheduler_status():
    """Return whether the scheduler is running, next/last run times, and last result."""
    return get_scheduler_status()


@router.post("/toggle")
async def scheduler_toggle():
    """Start the scheduler if stopped, stop it if running."""
    if _scheduler is not None and _scheduler.running:
        stop_scheduler()
        action = "stopped"
    else:
        start_scheduler()
        action = "started"

    return {"action": action, **get_scheduler_status()}
