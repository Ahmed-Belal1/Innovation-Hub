# Innovation Hub

This repository contains an interview prototype for Iskraemeco's Business Innovation Solutions team. Read docs/phase-1-plan.md and the current phase boundary before editing.

## Approval gates

Phases 1–5 are approved. Phase 6 covers Groq-assisted categorization, manager idea analysis and portfolio insights. Stop after Phase 6 verification and reporting. Obtain explicit user approval before starting Phase 7. Never infer approval from a bug fix or review question.

3. Shared idea discovery, submission, voting, comments, challenges and dashboard links, then pause.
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

Both roles can contribute. Require an explicit allowlisted persona for writes. Never accept user, author, voter or stage fields from a contribution request. Enforce read-only Implemented and Archived ideas, reject new links to closed challenges and keep private review data out of all public responses, including those requested by a manager. Retain Other as the eighth category. Challenge creation remains deferred.

Only a non-author manager may save a scorecard or move an idea. Keep all human decisions in the management API. Validate the expected version under a write lock. Edit evaluations only during Under Review and keep stage changes separate. Require a completed scorecard and reason to shortlist. Require pilot owner, objective and date to launch, an outcome to implement, and a reason to archive. Store stage and history atomically. Group coincident matrix points without shifting their coordinates. See docs/phase-4-verification.md for the walkthrough.

## Engineering

- Keep the React, TypeScript, Vite and Tailwind client under frontend/. Use existing shared components and local icons. Keep Recharts in the management bundle. Favor clear, typed, focused code and few dependencies.
- Use the existing Python 3.13 .venv, FastAPI, Pydantic and sqlite3. Keep SQL migrations ordered and additive. Enable foreign keys per connection. Use parameterized SQL, atomic writes and explicit public response schemas. Compute all metrics from actual records.
- The Vite proxy uses relative /api requests to a loopback-only server. Check the allowlisted demo persona server-side. Reset role-specific state when switching. The switcher is a local demonstration device, never enterprise authentication.
- Keep all data fictional and visibly labeled. Never print, copy into client code, commit or overwrite .env, keys, private settings, databases or local snapshots. Never log sensitive content. Tests use disposable databases. Never reset a user's working database.
- Keep a stable submission token for retries of the same form. Save one idea, its initial Submitted event and a pending indexing marker in one transaction. Queue local indexing after commit. AI cannot score or transition ideas. Preserve core workflows when providers fail.
- Groq requests require an explicit user action and use allowlisted fictional text. The backend alone reads the key. Keep validated review caches manager-only. Show author benefit excerpts with clear attribution. Label risks and dependencies as possibilities and link them to source context. Check portfolio citations against the submitted scope. A quote or link establishes context for an inference. Treat its validity as a separate review question.
- Use the pinned loopback Nomic model, the four public text fields and compatible normalized vectors only. Never store draft checks or expose vectors. Exclude archived proposals from recommendations, label partial coverage and keyword fallback, and keep similarity suggestions optional. Run the live retrieval evaluation on an isolated seed after any change to preprocessing, model or ranking. See docs/phase-5-verification.md.
- Build before running browser tests. Use the isolated preview helper for browser writes and rehearsals. Never point the write suite at the normal development server. Preserve screenshots from previous reviews.

## Presentation and verification

Prioritize crisp typography, deliberate spacing, keyboard access, responsive navigation, warm whites, quiet borders and restrained deep red. Avoid marketing layouts and simulated actions. Keep the interview path simple and reliable. Before handing off, run relevant checks from README.md including seed idempotency, API access, frontend build and browser inspection at 1366 x 768. Record limitations honestly. Update lockfiles and documentation with changes.
