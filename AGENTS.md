# Innovation Hub

This repository contains an interview prototype for Iskraemeco's Business Innovation Solutions team. Read docs/phase-1-plan.md and the current phase boundary before editing.

## Approval gates

Phase 2 is provisionally approved for review, permission adjustments and a local checkpoint. It covers foundation, schema, fictional seed, read-only verification endpoints, personas, UI shell, placeholder routes, tests and documentation. Stop after reporting results. Obtain explicit user approval before starting Phase 3 and each later phase. Never infer approval from a bug fix or review question.

3. Employee workflows, then pause.
4. Management and database-driven reporting, then pause. Use human scores only in the Impact vs. Technical Feasibility matrix.
5. Local semantic retrieval, then pause.
6. Groq integration, then pause. Compare eligible models on real application tasks before selecting a default. Separate author-provided claims from inferred risks and missing information. A quote does not prove an inference.
7. Final polish and rehearsals for both three- and five-minute demos.

## Authorization

Innovation Managers inherit every Employee permission. Keep shared navigation, dashboard actions and route access available to both personas. Restrict management pages and API responses to Innovation Managers. Test direct URLs and requests as well as visible controls.

| Product capability | Employee | Innovation Manager |
|---|---|---|
| Browse and search, submit and track own ideas, comment, participate in challenges, use employee-facing AI | Yes | Yes |
| Vote | Other authors only | Other authors only |
| Management workspace, private evaluations and decision notes, AI-assisted evaluation analysis | No | Yes |
| Evaluate, prioritize and change workflow stages | No | Yes, subject to the ownership rule |
| Management analytics and portfolio-level AI insights | No | Yes |

No user may vote for their own idea. No manager may evaluate or approve their own idea. A different manager must handle those decisions. In the single-manager demo, leave them pending. When implementing the relevant phases, compare the resolved actor ID with the stored author ID on the server before writing. Deny prohibited actions with 403, including approval through a stage change. Never rely on hiding a button. Keep private results out of Employee payloads and clear them on role change.

This matrix defines future behavior. Phase 2 includes only read-only previews, routing and persona switching. Do not add the deferred actions during this review.

## Engineering

- Keep the React, TypeScript, Vite and Tailwind client under frontend/. Use existing shared components and local icons. Recharts belongs to the future reporting phase. Favor clear, typed, focused code and few dependencies.
- Use the existing Python 3.13 .venv, FastAPI, Pydantic and sqlite3. Keep SQL migrations ordered and additive. Enable foreign keys per connection. Use parameterized SQL, atomic writes and explicit public response schemas. Compute all metrics from actual records.
- The Vite proxy uses relative /api requests to a loopback-only server. Check the allowlisted demo persona server-side. Reset role-specific state when switching. The switcher is a local demonstration device, never enterprise authentication.
- Keep all data fictional and visibly labeled. Never print, copy into client code, commit or overwrite .env, keys, private settings, databases or local snapshots. Never log sensitive content. Tests use disposable databases. Never reset a user's working database.
- No provider calls during Phase 2. Later, use separate local Ollama embeddings and backend-only Groq inference. AI cannot score or transition ideas. Preserve core workflows when providers fail.

## Presentation and verification

Prioritize crisp typography, deliberate spacing, keyboard access, responsive navigation, warm whites, quiet borders and restrained deep red. Avoid marketing layouts and simulated actions. Keep the interview path simple and reliable. Before handing off, run relevant checks from README.md including seed idempotency, API access, frontend build and browser inspection at 1366 x 768. Record limitations honestly. Update lockfiles and documentation with changes.
