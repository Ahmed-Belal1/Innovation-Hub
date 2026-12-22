# Innovation Hub

Local Iskraemeco interview prototype. **All people, records, discussions, decisions and outcomes are fictional.** Phase 2 provides a read-only application shell and a persistent demonstration database. Business actions and AI integrations are reserved for later approval.

## Start on this Windows machine

Use two PowerShell terminals. The existing virtual environment and frontend dependencies are ready. No activation script, AI server, API key or internet connection is needed to run this phase. If the local servers are already running, use the link below directly.

**Terminal 1 — backend**

```powershell
Set-Location -LiteralPath 'F:\Innovation hub - Iskraemeco'
& .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

**Terminal 2 — frontend**

```powershell
Set-Location -LiteralPath 'F:\Innovation hub - Iskraemeco\frontend'
npm.cmd run dev
```

Open [Innovation Hub](http://127.0.0.1:5173/). [API health](http://127.0.0.1:8000/api/health) should show `ok` and `ready`. The client proxies `/api` through Vite. Keep both processes on loopback. Press Ctrl+C in each terminal to stop servers that you started.

**Walkthrough** — Start as Salma Hassan. Check the four totals, recent records and challenge previews. Open the top-right persona menu and switch to Omar Nabil. Select Innovation Management to verify the manager-only count. Reload to confirm the selection stays in this tab. Switch back and the management link disappears. The menu is a local role demonstration. Anyone with access to this laptop can select either role.

### Restore dependencies only if needed

Run from the repository root on a fresh checkout. Create the virtual environment only if it is missing. Use a clean frontend directory for `npm ci`, which replaces its local dependencies. Never overwrite an existing private configuration.

```powershell
Set-Location -LiteralPath 'F:\Innovation hub - Iskraemeco'
if (-not (Test-Path -LiteralPath '.\.venv\Scripts\python.exe')) { py -3.13 -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock
& .\.venv\Scripts\python.exe -m pip check
Set-Location -LiteralPath '.\frontend'
npm.cmd ci --ignore-scripts --no-fund --no-audit
```

Python direct dependencies are in [requirements.txt](backend/requirements.txt) and the complete tested environment is pinned in [requirements.lock](backend/requirements.lock). [package.json](frontend/package.json) pins frontend packages, with the resolved tree in [package-lock.json](frontend/package-lock.json). The browser suite uses an existing Chrome installation, or set `$env:HUB_BROWSER = 'msedge'` for Edge. No browser binaries are bundled.

### Initialize, seed and verify SQLite

On startup the backend creates `data/innovation.sqlite3`, applies the ordered SQL migration and inserts the fixture if its seed marker is absent. Repeat starts preserve existing records. Normal HTTP requests use read-only SQLite connections. The explicit commands below run from the project root.

```powershell
& .\.venv\Scripts\python.exe -m backend.app.db init
& .\.venv\Scripts\python.exe -m backend.app.db seed
& .\.venv\Scripts\python.exe -m backend.app.db verify
```

- `init` creates the schema without populating an empty database.
- `seed` initializes if needed, inserts one coherent fictional set in a transaction, then verifies the clean baseline. Repeating it never clears or replaces saved records.
- `verify` opens the selected database read-only. A mismatch reports an error. Never discard a database to resolve a failed check.
- Dates are relative to the first seed run. The initial dashboard shows 24 ideas, 12 contributors, six departments and three challenges.

### Reset an isolated rehearsal safely

Stop the backend you started. Keep the normal database intact. In its terminal, run the following from the repository root. Each reset creates a fresh named rehearsal file. Old copies stay under the ignored `data/` directory. No deletion or overwrite is required.

```powershell
Set-Location -LiteralPath 'F:\Innovation hub - Iskraemeco'
$demoName = 'rehearsal-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.sqlite3'
if (Test-Path -LiteralPath (Join-Path 'data' $demoName)) { throw 'Choose a fresh rehearsal name' }
$env:HUB_DATABASE = $demoName
& .\.venv\Scripts\python.exe -m backend.app.db seed
if ($LASTEXITCODE -ne 0) { throw 'Seed failed. Inspect the error before continuing.' }
& .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Refresh the frontend. To return to the original dataset, stop that backend, remove only the temporary process variable with `Remove-Item -LiteralPath Env:\HUB_DATABASE -ErrorAction SilentlyContinue` and run the regular backend command. A new PowerShell terminal also starts without that temporary override. Only simple filenames ending in `.sqlite3` are accepted. Paths outside `data/` are excluded.

## Project map

```text
AGENTS.md                      conventions, privacy and approval gates
.env.example                   blank future provider settings
.env, .venv/                   existing private configuration and Python runtime, ignored
backend/
  app/config.py                local database filename and stage vocabulary
  app/db.py                    connections, schema version, initialization and CLI
  app/fixtures.py, seed.py     fictional narratives and transactional fixture
  app/main.py                  FastAPI, persona checks and read-only contracts
  migrations/001_foundation.sql
  tests/test_foundation.py
  requirements.txt, requirements.lock
data/                          local SQLite databases, ignored
frontend/
  index.html, public/mark.svg
  src/main.tsx, App.tsx        browser entry, navigation, role selector and guards
  src/api.ts                   typed API access
  src/pages.tsx                preview, shared UI elements and placeholders
  src/Illustration.tsx         original vector challenge diagrams
  src/styles.css               Tailwind tokens, layout and responsive rules
  tests/shell.test.mjs         headless Chrome smoke tests and screenshots
  vite.config.ts, tsconfig.json
  package.json, package-lock.json
docs/
  phase-1-plan.md              approved plan with all five amendments
  phase-2-verification.md      results and known limitations
  screenshots/                 browser captures from the test suite
```

## Read-only interface

| Method and route | Result |
|---|---|
| `GET /api/health` | Local database availability and seed readiness |
| `GET /api/bootstrap` | Selected identity, switchable personas, categories, departments, stages and fictional-data flag |
| `GET /api/preview` | Actual total ideas, distinct contributors, five recently updated ideas and three challenge previews with linked counts |
| `GET /api/management/preview` | Number of stored human evaluations, manager only |

The app sends `X-Demo-Persona` with `employee` or `manager`. Omission defaults to Employee. Invalid personas and unauthorized manager requests return 403. These are demonstration gates only. The private root `.env` is unused in Phase 2 and Vite environment file loading is disabled.

| Browser route | Phase 2 behavior |
|---|---|
| `/` | Read-only overview from SQLite |
| `/ideas`, `/ideas/:id` | Library and detail placeholders |
| `/challenges`, `/challenges/:id` | Directory and detail placeholders |
| `/submit` | Shared submission placeholder for Employees and Innovation Managers |
| `/manage`, `/manage/:id` | Manager-only review placeholders |

Both personas can access all shared routes, including Submit Idea from either the dashboard or the sidebar. Innovation Managers inherit Employee permissions. The [authorization matrix](docs/phase-1-plan.md#identities-and-permissions) covers both roles, management-only insights and future safeguards against self-votes, self-evaluation and self-approval. These write workflows remain outside Phase 2.

Unknown and unauthorized browser paths return to the overview. The preview uses the last loaded snapshot. Connectivity is checked on load, when the tab becomes visible and every 30 seconds while visible. Refresh to reload the data after a server or database change.

## Test and build

From a third terminal with both servers running and a clean seeded demo selected, run the following. The backend suite starts separate loopback servers with temporary databases. The frontend suite uses a disposable Chrome profile and refreshes only the named PNGs in `docs/screenshots/`.

```powershell
Set-Location -LiteralPath 'F:\Innovation hub - Iskraemeco'
& .\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
& .\.venv\Scripts\python.exe -m backend.app.db verify
Set-Location -LiteralPath '.\frontend'
npm.cmd run build
npm.cmd test
```

See [verification results and current limitations](docs/phase-2-verification.md). Stop for explicit approval before Phase 3.
