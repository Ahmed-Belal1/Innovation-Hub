# Innovation Hub

Innovation Hub is a local prototype for the Business Innovation Solutions team at Iskraemeco. Employees submit ideas and discuss them with colleagues. Innovation Managers review proposals, compare human evaluations and track pilots through implementation. All demo records and personas are fictional.

## First-time setup on Windows

Install Python 3.13 and Node.js 22.12+ with npm. Open PowerShell in the cloned repository. The first install requires internet access. Start each command block below from the repository root unless indicated otherwise.

```powershell
if (-not (Test-Path -LiteralPath '.\.venv\Scripts\python.exe')) { py -3.13 -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install -r backend/requirements.lock
& .\.venv\Scripts\python.exe -m pip check
Set-Location -LiteralPath '.\frontend'
npm.cmd ci --ignore-scripts --no-fund --no-audit
Set-Location ..
```

Python direct dependencies are in [requirements.txt](backend/requirements.txt) and the complete tested environment is pinned in [requirements.lock](backend/requirements.lock). [package.json](frontend/package.json) pins frontend packages, with the resolved tree in [package-lock.json](frontend/package-lock.json). The browser suite uses an existing Chrome installation, or set `$env:HUB_BROWSER = 'msedge'` for Edge. No browser binaries are bundled.

## Try the workflows without changing the baseline

Start a temporary database and a local copy of the app in one terminal. The first launch seeds 24 fictional ideas. You can try the full human workflow offline after setup. See [local semantic features](#local-semantic-features) and [Groq assistance](#groq-assistance) to enable the optional AI actions.

```powershell
Set-Location -LiteralPath '.\frontend'
npm.cmd run build
npm.cmd run rehearse
```

Open the **address printed by the rehearsal**, normally [127.0.0.1:4180](http://127.0.0.1:4180/). Writes survive browser refreshes within this session. Press Enter in its terminal to close the rehearsal and discard its data. Run `npm.cmd run rehearse` again for a fresh seed. Use the regular servers below for changes you want to keep.

### Walk through the demo

1. As **Salma Hassan**, open **Challenges**, select **Catch packing errors before dispatch** and choose **Submit Idea**.
2. Propose rescanning replacement carton labels after meter rework. Describe how a carton can receive the wrong label and how a rescan would catch it. Optionally try **Suggest Category** and **Check for Similar Ideas**. The existing pilot covers first packing.
3. Submit the proposal, switch to **Omar Nabil** and open **Review queue** under **Manage Innovation**. Select the new proposal and choose **Start Review**.
4. Enter all four human scores, priority and rationale. Save the evaluation, then choose **Shortlist** and record a reason. Open **Prioritization** to see the proposal on the matrix.
5. Return to **Overview** to check the updated counts and explore **AI Insights** if Groq is configured.

## Start the app with persistent storage

Open two PowerShell terminals in the repository root after completing setup. Start the Ollama desktop app for live semantic queries and indexing. Live generative AI actions use the backend Groq key and an internet connection. Core workflows run offline. If the local servers are already running, use the link below directly.

**Terminal 1 — backend**

```powershell
& .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

**Terminal 2 — frontend**

```powershell
Set-Location -LiteralPath '.\frontend'
npm.cmd run dev
```

Open [Innovation Hub](http://127.0.0.1:5173/). [API health](http://127.0.0.1:8000/api/health) should show `ok` and `ready`. The client proxies `/api` through Vite. Keep both processes on loopback. Press Ctrl+C in each terminal to stop servers that you started.

**Changes on port 5173 persist to the selected SQLite database.** Use the top-right persona menu to switch between Salma Hassan and Omar Nabil. The selection stays in this browser tab. Anyone with access to this laptop can select either role.

### Local semantic features

Start [Ollama](https://ollama.com/download) and run the following once if the model is missing. The app uses local embeddings for semantic search, draft comparisons and related ideas.

```powershell
ollama pull nomic-embed-text
```

The backend indexes pending, failed, missing or incompatible rows in the background on startup and queues each new idea after saving. Both personas can retry from the UI. For a manual catch-up, use the same `HUB_DATABASE` setting as the backend and wait for any current backfill to finish. Run these commands from the repository root.

```powershell
Invoke-RestMethod http://127.0.0.1:11434/api/version
(Invoke-RestMethod http://127.0.0.1:11434/api/tags).models | Select-Object name,digest
& .\.venv\Scripts\python.exe -m backend.app.embeddings
```

The command initializes a missing demo database and updates only the derived index on an initialized database. A repeat with unchanged records skips all provider requests. To warm up the model, run a **Semantic Search** before the demo. If the app labels a keyword fallback, allow the model to load, then select **Retry**. Use the rehearsal server for practice submissions.

Defaults in `.env.example` match this installation. Ollama reads optional process variables `OLLAMA_BASE_URL` (HTTP loopback only), `OLLAMA_EMBED_MODEL` and `OLLAMA_EMBED_DIGEST`. The model revision is pinned. Verify the installed tag, dimensions and evaluation before adopting a different digest. Changing the configured revision requires a restart and reindex.

### Groq assistance

For live AI suggestions, copy [the configuration template](.env.example) to `.env` in the repository root if you need a new configuration. Enter your own Groq key in that private file. Keep the key on the backend. Generation runs only on explicit request and sends fictional text to Groq.

The backend reads `GROQ_API_KEY`, `GROQ_MODEL` and optional `GROQ_STRUCTURED_MODE` from its process environment or private root `.env`. The tested default is `openai/gpt-oss-120b` in strict mode. The other supported model is `openai/gpt-oss-20b`. Restart the API after changing these settings. Use only approved fictional proposal text.

- On **Submit Idea**, use **Suggest Category** next to the category selector. Apply the result explicitly to use it.
- On a manager review, open **AI-assisted analysis**. Generate an analysis, or open the saved one and regenerate as needed. The author excerpts, inferred risks, dependencies and questions occupy separate sections.
- On the manager overview, **AI Insights** shows saved findings, the analyzed scope, evidence links and generation details. Generate or refresh on demand. A changed scope or model marks a saved result stale.

### Initialize, seed and verify SQLite

On startup the backend creates `data/innovation.sqlite3`, applies pending SQL migrations in order and inserts the fixture if its seed marker is absent. Migration 002 adds **Other** to existing installations without reassigning any ideas. Repeat starts preserve existing records. Reads use read-only connections. Each write runs in a transaction. The explicit commands below run from the project root.

```powershell
& .\.venv\Scripts\python.exe -m backend.app.db init
& .\.venv\Scripts\python.exe -m backend.app.db seed
& .\.venv\Scripts\python.exe -m backend.app.db verify
```

- `init` creates the schema without populating an empty database.
- `seed` initializes if needed, inserts one coherent fictional set in a transaction, then verifies the clean baseline. Repeating it never clears or replaces saved records.
- `verify` compares business records with the clean fixture and reports the derived index count separately. After legitimate contributions, `verify` and the baseline check in `seed` can report mismatches. Never discard a database to resolve a failed check.
- Dates are relative to the first seed run. The initial dashboard shows 24 ideas, 12 contributors, six departments and three challenges. The eight categories include **Other**, available in Submit Idea and Explore Ideas for both personas. It starts empty.

### Keep a separate rehearsal across server restarts

Stop the backend you started. Keep the normal database intact. In its terminal, run the following from the repository root. Each reset creates a fresh named rehearsal file. Old copies stay under the ignored `data/` directory. No deletion or overwrite is required.

```powershell
$demoName = 'rehearsal-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff') + '.sqlite3'
if (Test-Path -LiteralPath (Join-Path 'data' $demoName)) { throw 'Choose a fresh rehearsal name' }
$env:HUB_DATABASE = $demoName
& .\.venv\Scripts\python.exe -m backend.app.db seed
if ($LASTEXITCODE -ne 0) { throw 'Seed failed. Inspect the error before continuing.' }
& .\.venv\Scripts\python.exe -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

Refresh the frontend. To return to the original dataset, stop that backend, remove only the temporary process variable with `Remove-Item -LiteralPath Env:\HUB_DATABASE -ErrorAction SilentlyContinue` and run the regular backend command. A new PowerShell terminal also starts without that temporary override. Only simple filenames ending in `.sqlite3` are accepted. Paths outside `data/` are excluded.

## Project map

```text
AGENTS.md                      conventions, privacy and approval gates
.env.example                   local model defaults and blank future provider settings
.env, .venv/                   existing private configuration and Python runtime, ignored
backend/
  app/config.py                local database filename and stage vocabulary
  app/db.py                    connections, schema version, initialization and CLI
  app/fixtures.py, seed.py     fictional narratives and transactional fixture
  app/main.py                  FastAPI, common errors, bootstrap and previews
  app/contracts.py             validated writes, search filters, public responses
  app/contributions.py         shared HTTP routes and transaction boundaries
  app/ideas.py                 search, details, challenge counts and writes
  app/embeddings.py            loopback provider, vector validation, background indexing and CLI
  app/retrieval.py             filtered cosine ranking, coverage and recommendations
  app/ai_contracts.py          output schemas and evidence validation
  app/groq_ai.py               backend Groq client and versioned prompts
  app/ai_routes.py             shared categorization, manager analysis and portfolio cache
  app/management.py            manager authorization, analytics, review queue and versioned decisions
  migrations/001_foundation.sql, 002_other_category.sql
  tests/                       isolated API tests, browser API and labeled retrieval evaluation
  requirements.txt, requirements.lock
data/                          local SQLite databases, ignored
frontend/
  index.html, public/mark.svg
  src/main.tsx, App.tsx        browser entry, navigation, role selector and guards
  src/api.ts                   typed API access
  src/pages.tsx, shared.tsx    dashboard, shared controls and draft guard
  src/Management.tsx           restricted navigation, review queue and filters
  src/IdeaReview.tsx           proposal, scorecard and workflow controls
  src/Analytics.tsx, Matrix.tsx  portfolio charts and human prioritization
  src/managementTypes.ts, management.css  private response types and responsive layout
  src/Explore.tsx              filters, cards and pagination
  src/IdeaDetail.tsx           public proposal, history and collaboration
  src/Submit.tsx               structured submission and retry handling
  src/Suggestions.tsx          on-demand draft check, related ideas and recovery
  src/AI.tsx, ai.css            category assistance, idea analysis and portfolio insights
  src/Challenges.tsx           directory and individual challenges
  src/Illustration.tsx         original vector challenge diagrams
  src/styles.css, contribution.css  tokens, shell and responsive page styles
  tests/                       isolated Vite preview, rehearsal and Chrome tests
  vite.config.ts, tsconfig.json
  package.json, package-lock.json
```

## Local API

| Method and route | Result |
|---|---|
| `GET /api/health` | Local database availability and seed readiness |
| `GET /api/bootstrap` | Selected identity, switchable personas, categories, departments, stages and fictional-data flag |
| `GET /api/preview` | Actual total ideas, distinct contributors, five recently updated ideas and three challenge previews with linked counts |
| `GET /api/management/preview` | Number of stored human evaluations, manager only |
| `GET /api/management/analytics` | Totals, current stages, full category and department distributions, eight latest events |
| `GET /api/management/ideas` | Searchable queue including evaluation scores and pilot details |
| `GET /api/management/ideas/{id}` | Proposal, evaluation, version, permitted decisions, pilot owners and private history |
| `PUT /api/management/ideas/{id}/evaluation` | Create or revise a complete human scorecard during Under Review |
| `POST /api/management/ideas/{id}/transitions` | Change stage and append history in one transaction |
| `GET /api/ideas` | Public cards, viewer vote state, total, pagination, effective mode, fallback and coverage |
| `POST /api/ideas/similar` | Required title and optional problem, solution and benefits. Up to three public matches. No draft storage |
| `GET /api/ideas/{id}/related` | Up to three other public ideas using the saved vector, state and coverage |
| `POST /api/ideas/index/retry` | Queue background catch-up for both personas. Empty body, 202 accepted |
| `POST /api/ai/category` | Draft category suggestion for both personas. Returns suggested ID or abstention and reason |
| `GET /api/management/ideas/{id}/analysis` | Manager-only saved proposal analysis |
| `POST /api/management/ideas/{id}/analysis` | Generate or reuse a matching analysis for managers |
| `GET /api/management/portfolio-insights` | Manager-only saved portfolio insights and evidence |
| `POST /api/management/portfolio-insights` | Generate or reuse a matching portfolio snapshot for managers |
| `GET /api/ideas/{id}` | Public proposal, challenge, history, votes and plain-text comments |
| `POST /api/ideas` | Create a Submitted idea and first history entry. Replay an identical request safely |
| `PUT /api/ideas/{id}/vote` and `DELETE /api/ideas/{id}/vote` | Set or clear the viewer's vote and return the count and viewer state |
| `POST /api/ideas/{id}/comments` | Save a trimmed plain-text `body` of 1 to 1,000 characters with the active author and time |
| `GET /api/challenges` and `GET /api/challenges/{id}` | Challenge briefs, categories, open or closed state and current submission counts |

The app sends `X-Demo-Persona` with `employee` or `manager`. Shared reads default to Employee. Writes require an explicit persona. Unknown personas, self-votes on active ideas and unauthorized manager requests return 403. Unknown resources return 404. Read-only ideas and closed challenge links return 409 on prohibited writes. Invalid fields, including supplied author or voter IDs, return 422. Vite environment file loading is disabled.

AI actions require `fictional: true`. Category suggestion also takes `title`, `problem`, `solution` and `benefits`. Manager generation accepts `refresh: true` for explicit regeneration. GET reads only saved data. Portfolio generation samples at most 30 recent active ideas and displays measured counts and links. The app preserves the latest valid result if a refresh fails.

Search with `q` (up to 200 characters). Default `mode=keyword` requires every term in the four public fields, ignoring case. Use `sort=newest`, `oldest` or `most_upvoted`. With `mode=semantic` and nonempty text, results are ranked by cosine similarity. Unavailable embeddings yield labeled keyword results with the same filters. Both modes accept `category_id`, `department_id`, `status`, `challenge_id`, `mine=true`, one-based `page` and `limit` of 1 to 50. The API defaults to 20 results and the cards use eight. Explore includes archived records. Recommendations exclude them.

Submit `title` (5–120 characters), `problem` (10–1,000), `solution` (10–1,500), `benefits` (10–800), `department_id`, `category_id`, optional `challenge_id` and a stable `submission_token` (1–128). An atomic save returns 201. The same author retrying the same normalized content and token receives the original record with 200. Reusing the token for different content returns 409. Each new form generates a fresh token.

All `/api/management` operations require the manager persona. Queue parameters are `q`, `status`, `category_id`, `department_id`, `priority` (High, Normal, Low or `unscored`) and `sort` (queue, stage, score, priority, author or newest). Both writes require `expected_version` from the latest review. A stale version returns 409. Successful writes return the refreshed review. Shortlisting requires a completed evaluation and reason. A pilot requires an owner, objective and review date. Implementation requires an outcome and archiving requires a reason.

| Browser route | Current behavior |
|---|---|
| `/` | Dashboard with recent ideas, challenge spotlight, My Ideas and Submit Idea |
| `/ideas`, `/ideas/:id` | Keyword or semantic search, filters, proposal, public timeline, votes, discussion and related ideas |
| `/challenges`, `/challenges/:id` | Directory, challenge brief and associated ideas |
| `/submit` | Shared form with optional similarity check and `?challenge_id=1` preselection |
| `/manage` | Portfolio overview and chart drill-downs |
| `/manage?tab=queue`, `/manage?tab=matrix` | Review queue and prioritization |
| `/manage/:id` | Restricted proposal review, evaluation and separate stage decisions |

Innovation Managers inherit Employee permissions. Only managers can read private reviews and portfolio insights. Managers cannot evaluate or advance their own ideas. Public records exclude private evaluations and decision notes for both roles.

Unknown and unauthorized browser paths return to the overview. Dashboard totals refresh on return. Health is checked on load, when the tab becomes visible and every 30 seconds while visible. Refresh to see changes made in another browser tab.

## Test and build

Tests use temporary databases and do not need the development servers. Build before running browser tests. The retrieval evaluation and `test:semantic` use the installed local model. The opt-in `test:ai` suite also uses the Groq key for three requests and refreshes `docs/screenshots/phase-6/`. Other browser captures go to the ignored `frontend/test-results/` directory.

```powershell
& .\.venv\Scripts\python.exe -m unittest discover -s backend/tests -v
& .\.venv\Scripts\python.exe -m backend.tests.evaluate_retrieval
Set-Location -LiteralPath '.\frontend'
npm.cmd run build
npm.cmd test
npm.cmd run test:semantic
npm.cmd run test:ai
```

The build runs `tsc --noEmit` before Vite.
