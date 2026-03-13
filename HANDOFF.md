# OpenOutreach UI — Engineering Handoff Document

**Date:** 2026-03-12
**Time:** 21:55 PDT
**Author:** Claude Opus 4.6 (AI Engineering Team)
**Repository:** /home/dhawal/openoutreach-ui (local, not yet pushed to remote)
**Branch:** master

---

## 1. Project Overview

**OpenOutreach UI** is a custom Next.js + FastAPI frontend and backend built on top of [eracle/OpenOutreach](https://github.com/eracle/OpenOutreach), a self-hosted LinkedIn automation platform for B2B lead generation.

OpenOutreach (upstream) handles:
- LinkedIn profile discovery, enrichment, and qualification via Bayesian ML
- Automated connection requests via Playwright + LinkedIn Voyager API
- 3 active campaigns generating ~10,000 leads per day

Our UI provides:
- A modern CRM dashboard replacing the upstream Django Admin
- AI-powered lead scoring and message drafting via local Ollama
- Email outreach engine with sequences, templates, and tracking
- Workflow automation for hands-free lead processing
- Campaign analytics and conversion funnel visualization

**Both systems share the same `crm.db` SQLite database.**

---

## 2. Tech Stack

| Layer | Technology | Version |
|-------|-----------|---------|
| Frontend | Next.js (App Router) | 16.1.6 |
| UI Framework | React | 19.2.3 |
| Language | TypeScript (strict mode) | 5.x |
| Styling | Tailwind CSS | 4.x |
| Components | shadcn/ui (base-nova style) | v4 |
| Charts | Recharts | 3.x |
| Data Table | TanStack Table | 8.x |
| Toast | Sonner | latest |
| Backend | FastAPI | 0.115.12 |
| ORM | SQLAlchemy (async) | 2.0.40 |
| Database | SQLite via aiosqlite | 0.21.0 |
| AI | Ollama (local) | qwen2.5:7b |
| Email | Python stdlib (smtplib/imaplib) | — |
| Python | 3.12 (venv) | 3.12.x |

---

## 3. Architecture

```
┌─────────────────────────────────────────────────┐
│            OpenOutreach (upstream)                │
│  LinkedIn: Search → Enrich → Qualify → Connect   │
│  Bayesian ML (384-dim embeddings, BALD)          │
└──────────────────┬──────────────────────────────┘
                   │ writes to
┌──────────────────▼──────────────────────────────┐
│              crm.db (SQLite, 107 MB)             │
│  9,775 leads · 5,391 companies · 866 deals       │
│  + email_template, email_sequence, email_log...  │
└──────────────────┬──────────────────────────────┘
                   │ read/write
┌──────────────────▼──────────────────────────────┐
│           Our Platform (this repo)               │
│                                                  │
│  Backend (FastAPI, port 8600)                    │
│  ├── main.py          (CRM endpoints, AI)        │
│  ├── email_routes.py  (email engine endpoints)   │
│  ├── workflow_routes.py (automation rules)        │
│  ├── email_service.py (SMTP/IMAP service)        │
│  ├── models.py        (CRM models)               │
│  ├── email_models.py  (email/workflow models)     │
│  └── database.py      (engine, sessions)          │
│                                                  │
│  Frontend (Next.js, port 4300)                   │
│  ├── 16 pages across 10 route groups             │
│  ├── shadcn/ui component library                 │
│  ├── Recharts for data visualization             │
│  └── Sonner for toast notifications              │
└──────────────────────────────────────────────────┘
```

---

## 4. Codebase Statistics

| Metric | Count |
|--------|-------|
| Backend Python files | 7 |
| Backend lines of code | 3,444 |
| Frontend app code files | 20+ |
| Frontend lines of code | 7,033 |
| **Total lines of code** | **~10,477** |
| API endpoints | 40+ |
| Frontend pages | 16 |
| Git commits | 2 |

---

## 5. Database Schema

### Upstream Tables (from OpenOutreach Django)

| Table | Rows | Key Fields |
|-------|------|-----------|
| crm_lead | 9,775 | first_name, last_name, email, title, company_name, city_name, description (JSON LinkedIn data), disqualified |
| crm_company | 5,391 | full_name, website, phone, city_name, email, active |
| crm_deal | 866 | name, stage_id, lead_id, company_id, next_step, amount, active |
| crm_stage | 15 | name (New, Pending, Connected, Completed, Failed × 3 departments) |

### Tables Created by Our UI

| Table | Rows | Purpose |
|-------|------|---------|
| crm_activity | varies | Activity tracking (notes, calls, emails, meetings) on leads |
| email_template | 2 | Reusable email templates with merge variables |
| email_sequence | 1 | Multi-step drip campaign definitions |
| sequence_step | 3 | Individual steps within sequences |
| sequence_enrollment | 5 | Lead enrollment tracking in sequences |
| email_log | varies | Full audit trail of every email sent |
| email_settings | 0-1 | SMTP/IMAP configuration (Gmail app password) |
| workflow_rule | 3 | Automation trigger → action pairs |

### Key Relationships

```
crm_company ──< crm_lead ──< crm_deal ──> crm_stage
                    │
                    ├──< crm_activity
                    ├──< sequence_enrollment ──> email_sequence ──< sequence_step
                    └──< email_log
```

---

## 6. API Endpoints (40+)

### CRM Core (18 endpoints in main.py)

| Method | Path | Purpose |
|--------|------|---------|
| GET | /api/stats | Dashboard KPIs + chart data |
| GET | /api/leads | Paginated leads with search/filter/sort |
| GET | /api/leads/{id} | Lead detail with LinkedIn data |
| POST | /api/leads | Create new lead |
| PATCH | /api/leads/{id} | Update lead fields |
| POST | /api/leads/{id}/approve | Mark as not disqualified |
| POST | /api/leads/{id}/reject | Mark as disqualified |
| POST | /api/leads/bulk | Bulk approve/reject |
| POST | /api/leads/import | CSV file import |
| GET | /api/leads/swipe/next | Random leads for swipe review |
| GET | /api/companies | Paginated companies |
| GET | /api/companies/{id} | Company detail with leads |
| GET | /api/deals | Paginated deals |
| GET | /api/pipeline | Deals grouped by stage (kanban) |
| PATCH | /api/deals/{id}/stage | Move deal between stages |
| POST | /api/deals | Create new deal |
| GET | /api/facets | Filter dropdown values |
| GET | /api/export/leads | CSV/JSON export |
| GET/POST | /api/activities | Activity CRUD |
| GET | /api/health | Health check + Ollama status |

### AI Endpoints (4 in main.py)

| Method | Path | Purpose |
|--------|------|---------|
| POST | /api/ai/score-lead | AI lead scoring (0-100 + reasoning) |
| POST | /api/ai/draft-message | AI outreach message generation |
| POST | /api/ai/similar-leads | Find similar leads |
| POST | /api/ai/search | Natural language → SQL search |

### Email Engine (27 endpoints in email_routes.py)

| Method | Path | Purpose |
|--------|------|---------|
| GET/POST | /api/email/templates | Template CRUD |
| GET/PUT/DELETE | /api/email/templates/{id} | Template detail ops |
| GET/POST | /api/email/sequences | Sequence CRUD |
| GET/PUT | /api/email/sequences/{id} | Sequence detail |
| POST | /api/email/sequences/{id}/activate | Activate sequence |
| POST | /api/email/sequences/{id}/pause | Pause sequence |
| POST/PUT/DELETE | /api/email/sequences/{id}/steps | Step management |
| POST | /api/email/sequences/{id}/enroll | Enroll leads |
| GET | /api/email/enrollments | List enrollments |
| POST | /api/email/enrollments/{id}/pause | Pause enrollment |
| POST | /api/email/enrollments/{id}/resume | Resume enrollment |
| DELETE | /api/email/enrollments/{id} | Unenroll |
| POST | /api/email/send | Send single email |
| POST | /api/email/send-to-lead/{id} | Send via template |
| GET | /api/email/history | Email log history |
| GET | /api/email/analytics | Email analytics |
| GET | /api/email/track/open/{id} | Open tracking pixel |
| GET | /api/email/track/click/{id} | Click tracking redirect |
| POST | /api/email/process-queue | Process enrollment queue |
| GET/POST | /api/settings/email | Email settings |
| POST | /api/settings/email/test | Test SMTP connection |

### Workflow Automation (6 endpoints in workflow_routes.py)

| Method | Path | Purpose |
|--------|------|---------|
| GET/POST | /api/workflows | Rule CRUD |
| GET/PUT/DELETE | /api/workflows/{id} | Rule detail ops |
| POST | /api/workflows/{id}/toggle | Enable/disable rule |
| POST | /api/workflows/evaluate | Run all active rules |
| POST | /api/workflows/presets | Create preset workflows |

---

## 7. Frontend Pages (16)

### CRM Pages

| Route | Page | Features |
|-------|------|----------|
| `/` | Dashboard | 6 KPI cards, pie chart, line chart, bar chart, top locations |
| `/leads` | Leads Table | Search (debounced), sort, filter, bulk actions, CSV export, "New Lead" button |
| `/leads/[id]` | Lead Detail | Contact info, LinkedIn profile, inline edit, AI scoring, AI message draft (editable), activities/notes, email outreach (send, enroll, history), similar leads |
| `/leads/new` | Create Lead | 2-column form, validation, redirect on success |
| `/swipe` | Swipe Review | Tinder-style cards, keyboard shortcuts (a/r/s/arrows), animations, undo, session stats |
| `/pipeline` | Pipeline | 5-column kanban, drag-and-drop, optimistic updates, deal creation dialog |
| `/companies` | Companies | Clickable card grid, search, pagination, links to detail |
| `/companies/[id]` | Company Detail | Company info, associated leads list |
| `/search` | AI Search | Natural language query, example chips, result cards |

### Outreach Pages

| Route | Page | Features |
|-------|------|----------|
| `/sequences` | Sequences List | Card grid, status badges, activate/pause, enrollment counts |
| `/sequences/new` | Create Sequence | Multi-step builder with delay config, template selection |
| `/sequences/[id]` | Sequence Detail | Visual step timeline, enrollment dialog, stats, inline editing |
| `/templates` | Templates List | Card grid, category badges, duplicate, delete |
| `/templates/new` | Template Editor | Merge variable reference, HTML body, preview with sample data |
| `/campaigns` | Campaign Analytics | KPI cards, funnel chart, pie chart, recent emails table, queue processing |
| `/workflows` | Workflow Rules | Rule cards with trigger/action badges, toggle, create dialog, presets |
| `/settings` | Settings | Gmail SMTP configuration, connection test, setup instructions |

---

## 8. Key Design Decisions

### Architecture

1. **Shared SQLite database** — Both OpenOutreach daemon and our UI read/write `crm.db`. New tables (email_*, workflow_rule, crm_activity) are additive and don't modify upstream schema.

2. **Monolithic backend** — FastAPI with router separation (main.py for CRM, email_routes.py for email, workflow_routes.py for automation). Simple but functional for single-user.

3. **Client-side rendering** — All pages use `"use client"`. No Server Components utilized. Works fine for internal tool.

4. **Local AI** — Ollama with qwen2.5:7b runs on local GPU. Zero cloud dependency, zero API costs, full data privacy.

5. **Gmail via SMTP/IMAP** — App password auth instead of OAuth2. Simpler setup, no Google Cloud project needed.

### Data Model

6. **LinkedIn data in `description` field** — Upstream stores full LinkedIn JSON (~4-42 KB) in the lead's `description` text column. Our backend parses this with `parse_linkedin()` on every response.

7. **Stage ambiguity** — 3 departments share the same 5 stage names. Stage lookup by name returns the first match. Could cause issues with multi-department setups.

8. **No authentication** — All endpoints are publicly accessible. CORS is wildcard. Acceptable for localhost-only usage.

---

## 9. Running the Application

### Prerequisites

- Python 3.12+ with venv
- Node.js 18+ with npm
- Ollama with `qwen2.5:7b` model (for AI features)
- SQLite database at `/home/dhawal/openoutreach-ui/crm.db`

### Backend

```bash
cd /home/dhawal/openoutreach-ui/backend
source .venv/bin/activate
python main.py
# Runs on http://localhost:8600
```

### Frontend

```bash
cd /home/dhawal/openoutreach-ui/frontend
npm install  # first time only
npx next dev -p 4300
# Runs on http://localhost:4300
```

### Current Running State

Both servers are running in tmux sessions:
- `tmux attach -t backend` — Backend on port 8600
- `tmux attach -t frontend` — Frontend on port 4300

### Email Setup (for outreach features)

1. Enable 2-Step Verification on your Google Account
2. Go to Google Account → Security → App Passwords
3. Create an app password for "OpenOutreach"
4. Enter credentials at http://localhost:4300/settings

---

## 10. Files Inventory

### Backend (7 files, 3,444 lines)

| File | Lines | Purpose |
|------|-------|---------|
| main.py | ~960 | CRM endpoints, AI integration, app lifespan |
| models.py | ~115 | SQLAlchemy models: Lead, Company, Deal, Stage, Activity |
| database.py | ~25 | Engine, session factory, table creation |
| email_models.py | ~130 | Models: EmailTemplate, EmailSequence, SequenceStep, SequenceEnrollment, EmailLog, EmailSettings, WorkflowRule |
| email_service.py | ~300 | SMTP sending, IMAP replies, template rendering |
| email_routes.py | ~1,130 | 27 email/settings endpoints |
| workflow_routes.py | ~450 | Workflow CRUD + evaluation engine |

### Frontend Application Code (16 pages + shared, ~7,033 lines)

| File | Purpose |
|------|---------|
| src/lib/api.ts | API client with 40+ typed methods, all interfaces |
| src/lib/utils.ts | cn() utility for Tailwind class merging |
| src/hooks/use-debounce.ts | Generic debounce hook |
| src/components/sidebar.tsx | Navigation sidebar with dynamic stats |
| src/app/layout.tsx | Root layout with sidebar + Toaster |
| src/app/page.tsx | Dashboard |
| src/app/leads/page.tsx | Leads table |
| src/app/leads/[id]/page.tsx | Lead detail (largest file ~500 lines) |
| src/app/leads/new/page.tsx | Lead creation form |
| src/app/swipe/page.tsx | Swipe review |
| src/app/pipeline/page.tsx | Pipeline kanban |
| src/app/companies/page.tsx | Companies grid |
| src/app/companies/[id]/page.tsx | Company detail |
| src/app/search/page.tsx | AI search |
| src/app/sequences/page.tsx | Sequences list |
| src/app/sequences/new/page.tsx | Create sequence |
| src/app/sequences/[id]/page.tsx | Sequence detail |
| src/app/templates/page.tsx | Templates list |
| src/app/templates/new/page.tsx | Template editor |
| src/app/campaigns/page.tsx | Campaign analytics |
| src/app/workflows/page.tsx | Workflow rules |
| src/app/settings/page.tsx | Email settings |

---

## 11. Git History

```
ed84c52 feat: email outreach engine, workflow automation, and campaign analytics
3f1ecb9 feat: OpenOutreach CRM UI — full MVP with AI-powered lead management
```

**Not yet pushed to a remote repository.**

---

## 12. Known Limitations & Technical Debt

### Security (intentionally deferred)
- No authentication on any endpoint
- CORS wildcard (`*`) with `allow_credentials=True`
- App password stored as plaintext in SQLite
- No rate limiting on AI or email endpoints

### Data
- `description` field stores LinkedIn JSON — not indexable, parsed on every request
- Stage lookup by name is ambiguous (3 per name across departments)
- No entity resolution for company deduplication
- `ORDER BY RANDOM()` in swipe endpoint = full table scan
- `update_date` only set on PATCH, not on approve/reject

### Architecture
- All pages are `"use client"` monoliths — no Server Components
- No data fetching library (no TanStack Query / SWR)
- No test coverage (no tests exist)
- No error boundaries
- Single-file page components (no decomposition)
- SQLite single-writer limitation for concurrent access

### Email Engine
- Tracking pixel/click tracking only works if backend is publicly accessible
- No email bounce handling beyond logging
- Queue processing is manual (POST endpoint) — no background scheduler
- No A/B testing for subject lines or content
- SMTP sending is synchronous (blocks the async event loop briefly)

---

## 13. Recommended Next Steps

### Immediate (before production use)
1. **Background email scheduler** — Use APScheduler or a cron job to call `/api/email/process-queue` periodically
2. **Test email flow end-to-end** — Configure Gmail, create a sequence, enroll a test lead, verify delivery
3. **Add `.env` management** — Move Ollama URL, model name, SMTP defaults to environment variables

### Short-term
4. **Closed-loop ML feedback** — Feed closed-won deal profiles back to OpenOutreach's qualifier
5. **Campaign-level filtering** — Surface OpenOutreach's 3 campaigns as filter options
6. **Reply sentiment analysis** — Use Ollama to classify replies as positive/negative/neutral
7. **Meeting booking integration** — Calendar link in outreach messages

### Medium-term
8. **Authentication** — API key or JWT middleware
9. **PostgreSQL migration** — Replace SQLite for concurrent access
10. **Background workers** — Celery or similar for email sending, reply checking, workflow evaluation
11. **Multi-channel** — Twitter/X DMs, WhatsApp Business
12. **Inbound landing pages** — Capture leads who find you organically

---

## 14. Active Campaigns (from OpenOutreach)

| Campaign | Target | Status |
|----------|--------|--------|
| AI Deployment Services | CTOs, VP Engineering at enterprises (Financial Services, Healthcare, Legal) | Active |
| OpenOutreach Self-Promotion | Indie hackers, bootstrapped founders, growth hackers | Active |
| Data Integration Services | CDOs, VP Data Engineering needing SAP/NetSuite/Snowflake integration | Active |

**LinkedIn profile:** dhawal.chheda@gmail.com
**Connect limit:** 100/week
**Data window:** Feb 25 – Mar 12, 2026 (~2.5 weeks)

---

## 15. Environment Details

| Item | Value |
|------|-------|
| Machine | Linux 6.8.0-101-generic |
| LAN IP | 192.168.1.106 |
| Backend Port | 8600 |
| Frontend Port | 4300 |
| Python venv | /home/dhawal/openoutreach-ui/backend/.venv |
| Database | /home/dhawal/openoutreach-ui/crm.db (107 MB) |
| Ollama | http://localhost:11434 (qwen2.5:7b) |
| tmux sessions | `backend`, `frontend` |

---

*Generated by Claude Opus 4.6 — 2026-03-12 21:55 PDT*
