# Phase 2 verification

**22 December 2026 · Windows 11 Enterprise x64 · Local fictional demonstration**

The API, database, navigation and two-persona shell were exercised together. The application is read-only. The five approved amendments are in the [updated plan](phase-1-plan.md). Startup, tests and isolated rehearsal instructions are in the [README](../README.md).

## What passed

| Check | Observed result |
|---|---|
| Database creation | SQLite 3.49.1 initialized the schema and fictional seed in the ignored data directory. Foreign key and integrity checks passed. |
| Baseline | All 24 titles and starting stages matched the approved plan. Twelve authors are distributed two per department, plus a separate manager. |
| Seed idempotency | The live SQLite file had the same checksum before and after reseeding. A disposable database also produced identical SQL dumps. |
| Persistence | Stopped and restarted the local Uvicorn process. The checksum remained unchanged and the proxied health check passed. An independent restart test preserved a modified test title. |
| Isolated rehearsal | Two distinct temporary databases initialized to the same totals. An out-of-directory filename was rejected. The working database did not change. |
| API and privacy | Health and bootstrap succeeded. The employee, missing-header and invalid persona probes returned 403 on the manager endpoint. Manager received 12. Public responses omit private fields. |
| Frontend build | TypeScript check and Vite production build passed. No provider key markers or provider endpoints found in compiled client code. |
| Browser | All eight defined route patterns, unknown path fallback, direct restricted URLs, persona changes, reload, sidebar collapse, challenge preview controls, drawer Escape and retry after simulated health failure passed. No browser runtime errors or third-party requests were observed. |
| UI | Inspected Chrome captures at 1366 × 768. All five preview rows and the challenge panel fit. Verified horizontal fit at widths 320, 390, 768, 1024, 1100, 1280, 1366 and 1440 pixels. The compact header retains the fictional-data label. |
| Dependencies and Git | Python dependency check passed. Frontend lock and manifest match. The checkpoint review verified 31 private or generated path exclusions and the explicit list of 37 public project files. |

**Automated suites** — 6 backend tests and 4 browser tests passed. The API tests use disposable SQLite databases with live loopback Uvicorn instances. Browser tests use Playwright Core with a fresh headless Chrome profile against the local Vite proxy.

## Database inventory

| Record | Count |
|---|---:|
| Ideas | 24 |
| Employee contributors | 12 |
| Users including Omar Nabil | 13 |
| Departments | 6 |
| Categories | 7 |
| Challenges | 3 |
| Linked ideas | 9 |
| Human scorecards | 12 |
| Votes | 107 |
| Comments | 26 |
| Status history entries | 63 |
| Embeddings and AI results | 0 |

| Submitted | Under Review | Shortlisted | Pilot | Implemented | Archived |
|---:|---:|---:|---:|---:|---:|
| 6 | 6 | 4 | 3 | 3 | 2 |

Each challenge has three linked ideas. Two are open and the field connectivity challenge is closed. History checks covered the initial author, transition order, decision actor, scoring before shortlisting and engagement before closure. The packing pilot carries the human scores 4, 4, 5, 3 and the question about label reprints.

## Tested environment

- Python 3.13.5 in the existing virtual environment, pip 25.1.1, FastAPI 0.168.4, Pydantic 2.14.4 and Uvicorn 0.58.0. Existing python-dotenv 1.2.4 retained. See [Python lock](../backend/requirements.lock) for transitive pins.
- Node.js 24.18.0 for development and production build, npm 11.16.0. The host browser test process also passed with the host Node 22.17.0 installation. The Windows host can resolve bare Python to Anaconda. Use the explicit interpreter path in the README.
- React and React DOM 19.3.1, React Router DOM 7.18.8, Lucide React 1.95.0 and Inter Variable 5.3.2 served locally.
- Vite 8.4.5, React plugin 6.4.0, TypeScript 7.1.2, Tailwind CSS and Vite plugin 4.3.5, React types 19.3.0, React DOM types 19.3.4 and Playwright Core 1.66.1. See [npm lock](../frontend/package-lock.json).

## Phase 2 authorization review

Both roles now have the dashboard submission shortcut, sidebar submission link and direct access to all six shared routes. Only managers see the fifth navigation item. An Employee opening either management route returns to the dashboard. The live API returns 403 for an Employee or a missing persona at the management preview, and 200 for the manager. Switching back removes the management link and review count. The [approved matrix](phase-1-plan.md#identities-and-permissions) also defines future ownership checks. No submission, engagement, scoring or approval actions run in this checkpoint.

## Screenshots

Each desktop PNG captures the complete 1366 × 768 viewport. The two navigation views include a hover state and the expanded sidebar.

| Employee | Innovation Manager |
|---|---|
| [Dashboard](screenshots/employee-dashboard-1366x768.png) | [Review workspace](screenshots/manager-workspace-1366x768.png) |
| [Sidebar and navigation](screenshots/employee-navigation-1366x768.png) | [Dashboard and navigation](screenshots/manager-navigation-1366x768.png) |

- [Demo persona menu](screenshots/demo-persona-switcher-1366x768.png)
- [Explore Ideas](screenshots/explore-ideas-1366x768.png)
- [Submit Idea](screenshots/submit-idea-1366x768.png)
- [Challenges](screenshots/challenges-1366x768.png)
- [Compact header and mobile preview at 390 × 844](screenshots/mobile-390.png)

### Visual findings

The dashboard title, totals and idea rows form a clear reading order. Shared headers, card edges and row spacing align across roles. The deep red action and selected link are easy to find. Status labels pair color with text, and the single challenge illustration relates directly to the topic. No clipping or horizontal overflow appeared in the eight desktop captures. The menu stays within the viewport.

The following observations are for feedback before any redesign.

- Innovation Management wraps to two lines, making that row taller than adjacent items. The full label remains legible.
- Role captions, authors and status labels are about 11.5–12 px. Check readability on a shared interview screen.
- The placeholder pages leave substantial empty space. The primary Submit idea button currently leads to a preview. Its sidebar counterpart also uses different capitalization. The planned forms and lists will eventually fill these areas.

## Limits and next gate

- The persona header can be selected by any local user. The server enforces the selected role on the manager endpoint. Do not deploy this mechanism to a shared network.
- Only the shell preview and readiness checks are live. There are no idea writes, engagement controls, evaluators, reporting charts or matrix yet. Detail routes intentionally resolve to placeholders.
- No model calls, credentials, AI integrations, generated analysis or embeddings were needed. The default Groq model will be selected after the Phase 6 comparison. Ollama readiness is outside this phase.
- Verification used local Chrome on Windows. Other browsers, real phones and production hosting remain untested. The older Windows 11 22H2 installation remains an environment maintenance consideration.
- Phase 3 requires explicit approval. Its scope is idea browsing and details, filterable lists, challenge-linked submission, comments and reversible voting.
