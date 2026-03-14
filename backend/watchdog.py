#!/usr/bin/env python3
"""Watchdog script for OpenOutreach lead generation.

Checks every 15 minutes:
1. Is the Docker container running?
2. Are new leads being discovered? (>0 in the last hour)
3. Are there unused keywords left?

If any check fails, logs a warning and optionally restarts the container.

Run via cron:
  */15 * * * * /home/dhawal/openoutreach-ui/backend/.venv/bin/python /home/dhawal/openoutreach-ui/backend/watchdog.py >> /home/dhawal/openoutreach-ui/watchdog.log 2>&1
"""

import json
import sqlite3
import subprocess
import sys
from datetime import datetime, timezone

DB_PATH = "/home/dhawal/.openclaw/workspace/openoutreach-deploy/assets/data/crm.db"
CONTAINER = "openoutreach"
LOG_FILE = "/home/dhawal/openoutreach-ui/watchdog.log"


def log(msg: str):
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    print(f"[{ts}] {msg}")


def container_running() -> bool:
    result = subprocess.run(
        ["docker", "inspect", "-f", "{{.State.Running}}", CONTAINER],
        capture_output=True, text=True, timeout=10,
    )
    return result.stdout.strip() == "true"


def restart_container():
    log("ACTION: Restarting container...")
    result = subprocess.run(
        ["docker", "compose", "restart"],
        capture_output=True, text=True, timeout=120,
        cwd="/home/dhawal/openoutreach-ui",
    )
    if result.returncode == 0:
        log("Container restarted successfully")
    else:
        log(f"RESTART FAILED: {result.stderr.strip()}")


def check_leads() -> dict:
    conn = sqlite3.connect(DB_PATH)
    try:
        total = conn.execute("SELECT COUNT(*) FROM crm_lead").fetchone()[0]
        last_hour = conn.execute(
            "SELECT COUNT(*) FROM crm_lead WHERE creation_date >= datetime('now', '-1 hour')"
        ).fetchone()[0]
        last_24h = conn.execute(
            "SELECT COUNT(*) FROM crm_lead WHERE creation_date >= datetime('now', '-24 hours')"
        ).fetchone()[0]
        with_email = conn.execute(
            "SELECT COUNT(*) FROM crm_lead WHERE email IS NOT NULL AND email <> ''"
        ).fetchone()[0]
        unused_kw = conn.execute(
            "SELECT COUNT(*) FROM linkedin_searchkeyword WHERE used = 0"
        ).fetchone()[0]
        return {
            "total": total, "last_hour": last_hour, "last_24h": last_24h,
            "with_email": with_email, "unused_keywords": unused_kw,
        }
    finally:
        conn.close()


def refill_keywords():
    """Generate fresh keywords via Gemini if running low."""
    import urllib.request

    conn = sqlite3.connect(DB_PATH)
    try:
        campaigns = conn.execute("""
            SELECT lc.id, ag.name, lc.product_docs, lc.campaign_objective,
                   (SELECT COUNT(*) FROM linkedin_searchkeyword sk
                    WHERE sk.campaign_id = lc.id AND sk.used = 0) AS unused
            FROM linkedin_campaign lc
            JOIN common_department cd ON cd.group_ptr_id = lc.department_id
            JOIN auth_group ag ON ag.id = cd.group_ptr_id
        """).fetchall()

        env_path = "/home/dhawal/.openclaw/workspace/openoutreach-deploy/assets/.env"
        api_key = None
        with open(env_path) as f:
            for line in f:
                if line.startswith("LLM_API_KEY="):
                    api_key = line.split("=", 1)[1].strip()

        if not api_key:
            log("WARNING: No LLM_API_KEY found, cannot refill keywords")
            return

        for cid, name, docs, obj, unused in campaigns:
            if not docs or not obj:
                continue
            if unused >= 10:
                continue

            log(f"Refilling keywords for {name} ({unused} remaining)...")
            body = json.dumps({
                "model": "gemini-2.5-flash-lite",
                "messages": [{"role": "user", "content": (
                    f"Generate 50 diverse LinkedIn People search keywords.\n\n"
                    f"Product: {docs[:500]}\n\nObjective: {obj[:500]}\n\n"
                    f"Return ONLY a JSON array of strings. Each should be a realistic "
                    f"LinkedIn search query like 'CTO Financial Services'."
                )}],
                "temperature": 0.9, "max_tokens": 2000,
            }).encode()

            req = urllib.request.Request(
                "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
                data=body,
                headers={
                    "Authorization": f"Bearer {api_key}",
                    "Content-Type": "application/json",
                },
            )
            try:
                resp = urllib.request.urlopen(req, timeout=30)
                data = json.loads(resp.read())
                content = data["choices"][0]["message"]["content"].strip()
                if content.startswith("```"):
                    content = content.split("\n", 1)[1].rsplit("```", 1)[0]
                keywords = json.loads(content)

                inserted = 0
                for kw in keywords:
                    try:
                        conn.execute(
                            "INSERT INTO linkedin_searchkeyword (keyword, used, campaign_id) VALUES (?, 0, ?)",
                            (kw, cid),
                        )
                        inserted += 1
                    except sqlite3.IntegrityError:
                        pass
                conn.commit()
                log(f"  Inserted {inserted} keywords for {name}")
            except Exception as e:
                log(f"  ERROR generating keywords for {name}: {e}")
    finally:
        conn.close()


def main():
    issues = []

    # 1. Container check
    running = container_running()
    if not running:
        issues.append("Container is NOT running")
        log("ALERT: Container not running — restarting")
        restart_container()
        return  # wait for next check

    # 2. Lead throughput
    stats = check_leads()
    log(
        f"OK: {stats['total']} total, {stats['last_hour']}/hr, "
        f"{stats['last_24h']}/24h, {stats['with_email']} emails, "
        f"{stats['unused_keywords']} unused keywords"
    )

    if stats["last_hour"] == 0 and stats["last_24h"] > 0:
        log("WARNING: No new leads in the last hour (but had some in 24h)")

    if stats["last_24h"] == 0:
        issues.append("Zero leads in 24 hours")
        log("ALERT: Zero leads in 24h — restarting container")
        restart_container()

    # 3. Keyword check — auto-refill if running low
    if stats["unused_keywords"] < 10:
        log(f"WARNING: Only {stats['unused_keywords']} unused keywords — refilling")
        refill_keywords()

    if issues:
        log(f"ISSUES: {', '.join(issues)}")
    else:
        log("All checks passed")


if __name__ == "__main__":
    main()
