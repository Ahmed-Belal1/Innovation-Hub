# Phase 5 review | Local semantic intelligence

23 December 2026 · Fictional interview data · Awaiting approval

**Interview result** — Both personas saw **Match meter serials to cartons at first packing** first when checking **Recheck replacement carton labels after meter rework**. The existing pilot covers initial packing. The new proposal covers the later rework handoff. A match leaves submission available.

The local Phase 4 checkpoint is `76d7d936a9b2984efb97e03b594375b1bc2cf867`. Staged paths and credential patterns were checked before commit. Private settings, databases, journals, environments and generated outputs were excluded. Nothing was pushed. Phase 5 changes remain available for review. No Groq work, database migration, separate vector store, package installation or model download was needed.

## Rehearse safely

Use the [Windows startup and rehearsal instructions](../README.md#try-the-workflows-without-changing-the-baseline). Use the address printed by the **new** rehearsal process. The ordinary development app on port 5173 keeps writes.

1. In Explore Ideas select **Semantic Search**. Try “Verify a repaired meter goes into the box with the right replacement sticker”. Select **Search**. The packing pilot should lead. Filter by Manufacturing and quality, Manufacturing, Pilot and Catch packing errors before dispatch.
2. Open the packing challenge and start a submission. Use the [interview text](phase-1-plan.md#13-three-minute-interview-walkthrough) in the plan or the [four exact fields](../backend/tests/retrieval_cases.py). Choose Quality for the submitting department.
3. Select **Check for Similar Ideas**. Inspect the first proposal in a new tab. Return to the form and edit a text field to clear the suggestions. Recheck when ready. Close the results or scroll down to submit.
4. After saving, look for **Related Ideas** on the new proposal. A pending message may appear briefly. Refresh after indexing or select **Retry**. The new proposal never recommends itself. The manager inherits these features.
5. For a cold model, allow about a minute before the interview. If the app returns a labeled keyword fallback, leave Ollama running and retry. A second launch on a fully indexed database skips inference, so perform one semantic query to warm the model.

### Chrome screenshots

All captures include the full visible 1366 × 768 application. The automated preview used a fresh temporary SQLite database. The regular development database was never used for browser writes.

| Screen | What to inspect |
|---|---|
| [Semantic search](screenshots/phase-5/semantic-search-1366x768.png) | Explicit mode, four filters, relevance ordering and first result |
| [Check a draft](screenshots/phase-5/check-draft-1366x768.png) | Optional action alongside the four proposal fields |
| [Similar ideas](screenshots/phase-5/similar-ideas-1366x768.png) | Three links with excerpts, categories and stages |
| [Related ideas](screenshots/phase-5/related-ideas-1366x768.png) | Newly submitted idea with three other public proposals |
| [Keyword fallback](screenshots/phase-5/keyword-fallback-1366x768.png) | Unindexed preview with explicit fallback label and retry |

At laptop width the draft and three suggestions fit together. The results push classification and submission down until dismissed. Long excerpts are intentionally limited to two lines. Narrow-screen checks at 390 × 844 found no horizontal overflow in search, suggestions or detail.

## Local validation and persistence

Ollama 0.40.25 responded on `http://127.0.0.1:11434`. The installed `nomic-embed-text:latest` reported the embedding capability and Nomic BERT architecture. The public model digest is `0a109f422b47e3a30ba2b10eca18548e944e8a23073ee3f3e947efcf3c45e59f`. Real `POST /api/embed` probes before implementation returned **768 finite numbers** each. The raw document norm was 1.0000004 and the query norm was approximately 1.

| Measurement | Observed |
|---|---|
| First successful cold document probe | 52,187.1 ms wall time, including 34,258.2 ms of model loading |
| Immediately following query | 71.9 ms |
| Final isolated backfill | 24 of 24 in 2,110.7 ms, six batches of four |
| Reopened SQLite database, new index service | 24 reused, zero new provider requests |
| Final ten warm queries | Median 53.1 ms, range 47.0–92.5 ms, zero retries |
| Full interview draft | 96.0 ms in the evaluation |
| Working database | 25 of 25 ready in 2.33 s. Repeat took 0.02 s and generated zero vectors |

The working database contained one additional idea before indexing. A hash of the SQLite dump excluding embedding inserts matched before and after. SQLite integrity was OK and foreign key checks returned no violations. The normal API was restarted and both personas retrieved 25 of 25 indexed records through Vite. The temporary rehearsal still contained 24 ideas after both roles checked the full draft. Its 22 non-archived candidates produced the same order for both roles.

## Retrieval evaluation

Run `.\.venv\Scripts\python.exe -m backend.tests.evaluate_retrieval` from the repository root. Labels live in [retrieval_cases.py](../backend/tests/retrieval_cases.py) and are used only by tests. All five expected results ranked first, exceeding the planned four top-three hits. The five unrelated controls returned empty lists. The best raw cosine for each control is included below to show what the cutoff removed.

| Query topic | Expected ID | First returned IDs | Best cosine | Generation ms |
|---|---:|---|---:|---:|
| Replacement sticker on a repaired meter | 9 | 9, 22, 10 | 0.6812 | 47.0 |
| Tap running all night | 17 | 17 | 0.6977 | 67.5 |
| Explaining increased water charges | 19 | 19, 23, 17 | 0.7331 | 50.9 |
| Warning before prepaid credit runs out | 24 | 24, 19, 2 | 0.6666 | 49.8 |
| Simulated jobs for new installers | 22 | 22 | 0.7151 | 58.8 |
| Sourdough | — | None | 0.5361 | 92.5 |
| Hiking in the Swiss Alps | — | None | 0.5084 | 90.6 |
| Beginner violin lessons | — | None | 0.5372 | 47.0 |
| Balcony flowers | — | None | 0.5714 | 55.3 |
| Planetary rings | — | None | 0.4684 | 50.1 |

**Full four-field draft** ranked #9 Match meter serials to cartons at first packing (0.8400), #11 Route failed units to a rework queue (0.7712) and #16 Reuse transport trays for meters (0.7561). Searching just the title as a query returned #9, #16 and #11 first. Queries and documents use different Nomic prefixes.

The 0.61 search cutoff was selected using this small fictional set. These are calibration results. They do not estimate accuracy on new portfolios. Secondary matches can be broad, such as installer training for the packing query. The UI uses ordering without percentages or duplicate warnings. Draft and detail recommendations return the closest three eligible proposals even if the relationship is weak.

## Implementation and API

- `backend/app/embeddings.py` normalizes whitespace, labels title, problem, solution and benefits in order, and formats saved proposals and drafts with `search_document: `. Search uses `search_query: `. No votes, comments, author details, workflow status or private evaluations enter the text. Local requests disable truncation and request 30 minutes of model residency. The provider checks the tag and pinned digest around inference.
- SQLite stores the current model, digest, recipe, content fingerprint, 768 dimensions, normalized vector, state, timestamp and safe failure code in `idea_embeddings`. Validation rejects missing, malformed, non-finite, zero or incompatible vectors. The worker rechecks content before saving. Ready rows matching the configuration skip inference. No provider request runs inside a database transaction.
- A single in-process worker handles backfill, post-commit indexing and interactive inference. The app waits up to four seconds for interactive work. A running cold load can finish in the background with a longer 100-second provider budget. Queued requests that time out are canceled. Restart or retry recovers pending, failed and stale records.
- `backend/app/retrieval.py` filters before ranking, compares normalized vectors using dot products, breaks ties by ascending idea ID and paginates after ranking. Explore retains archived, read-only proposals. Draft and detail suggestions exclude archived candidates. Detail reads compatible stored vectors offline.
- Both personas can use the following routes. POST requests require an explicit valid demo persona. Responses use public proposal cards and never return vectors or evaluation notes.

| Route | Behavior |
|---|---|
| `GET /api/ideas?mode=semantic&q=…` | Extends keyword browsing. Reports effective mode, fallback reason and eligible coverage. Preserves category, department, stage, challenge and ownership filters. |
| `POST /api/ideas/similar` | Requires title and accepts the three optional descriptive fields. No draft persistence. |
| `GET /api/ideas/{id}/related` | Returns up to three other ideas, coverage and readiness. No live inference. |
| `POST /api/ideas/index/retry` | Requests a background catch-up and returns 202. Concurrent full refreshes are coalesced. |
| `POST /api/ideas` | Existing creation and idempotent replay semantics. Only a new, committed idea schedules indexing. |

## Verification and limits

- **29 backend tests passed**, including conflicting revisions, corrupt vectors, self-exclusion, archived candidates, both roles, invalid identities, filters, privacy, offline fallback, recovery, replay and writes during slow inference. Connection refusal used a reserved non-listening loopback port. The installed service stayed running.
- **Production build passed** with TypeScript checking and Vite. **14 existing Chrome tests and 4 semantic Chrome tests passed**, including live indexing of a new idea, no requests while typing, a late response after a manager edit, preserved drafts, unrelated input, combined filters, mobile layout and submission without suggestions. See [test commands](../README.md#test-and-build).
- Startup and load vary. Early short probes timed out, one calibration query exceeded four seconds and an earlier backfill took 30.48 seconds. Warm timings can vary with load on this laptop. Fallback is labeled and kept separate from semantic results.
- This is a small local portfolio. Ranking scans eligible SQLite rows. A failed batch defers remaining work until retry. After a model update, check the installed revision and validate compatibility before changing the pin. Queries can appear in local browser history. Keep the demo fictional and run the API without access logs.

**Approval gate** — Stop here. Phase 6 requires explicit approval.
