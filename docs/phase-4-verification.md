# Phase 4 review · Innovation management

**Ready for review.** Phase 3 was checkpointed locally at `4123bd4dfedfeb8b92d6ad84551a2a01e5681f7f` after a scan of all 56 staged paths and contents. The scan flagged no private paths or credential patterns. There was no push. Both personas keep the community dashboard and contribution tools. Choose **Omar Nabil → Manage Innovation** to see the additional workspace.

[Windows startup and test commands](../README.md) · [API contracts](../README.md#local-api) · [Scoring rubric](phase-1-plan.md#manager-scorecard) · [Screenshots](#screenshots)

## Interview rehearsal

Use the [isolated rehearsal](http://127.0.0.1:4180/) for all example writes. If it has closed, use [the rehearsal commands](../README.md#try-the-workflows-without-changing-the-baseline) and open the printed address. The persistent development server on port 5173 keeps its own data. Dates on fresh examples are relative to each seed run.

1. As **Salma Hassan**, open **Catch packing errors before dispatch** from the dashboard. Inspect *Match meter serials to cartons at first packing*. This pilot covers the initial check. Follow **Back to challenge → Submit Idea**.
2. Use the proposal below. Leave Quality, Manufacturing and quality, and the packing challenge selected. Submit, then check the dashboard for 25 ideas and four packing submissions.
3. Switch to **Omar Nabil**. Choose **Manage Innovation → Review queue**. Search for `replacement carton`, open Salma's proposal and select **Start Review**.
4. Choose 4 for business impact, 4 for technical feasibility, 5 for strategic alignment and 3 for ease of implementation. Select **High** and use the rationale below. The sum is **16/20**. Select **Save evaluation**. The idea stays **Under Review**.
5. Select **Shortlist**, enter the separate decision reason and click **Confirm shortlist**. Reload the page. Confirm the saved reviewer, score and private note are present. The next forward action is **Launch Pilot**.
6. Return to **Manage Innovation → Overview**. Confirm five shortlisted ideas. Select **Prioritization** and the point at feasibility 4 and impact 4. The five proposals at that coordinate include Salma's. Open her proposal directly from the list.
7. Switch back to **Salma Hassan**. Open the recent idea. The public history shows Submitted, Under Review and Shortlisted. The management link, private rationale, decision reason, priority and scores are absent.

| Field | Fictional example |
|---|---|
| Title | Recheck replacement carton labels after meter rework |
| Problem | A reworked meter may receive a new carton label after the original serial check. The replacement can be attached to the wrong carton. |
| Solution | At the rework exit, rescan the meter serial and the replacement label. Route mismatches to the quality lead before release. |
| Expected benefits | Catch label mismatches before dispatch and give Quality a traceable exception record. |
| Human rationale | The current pilot covers initial packing. The rework handoff needs its own exception test. |
| Shortlist reason | Ask Quality to confirm reprint authorization and test a mismatched replacement label before any pilot commitment. |

## Observed results

The isolated test database produced the following counts. These values are test expectations. The UI obtains all totals and scores from the API.

| Checkpoint | Total | Authors | Submitted | Under Review | Shortlisted | Pilot | Implemented | Archived | Evaluated | Packing |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Fresh rehearsal | 24 | 12 | 6 | 6 | 4 | 3 | 3 | 2 | 12 | 3 |
| Salma submits | 25 | 12 | 7 | 6 | 4 | 3 | 3 | 2 | 12 | 4 |
| Omar starts review | 25 | 12 | 6 | 7 | 4 | 3 | 3 | 2 | 12 | 4 |
| Omar saves the evaluation | 25 | 12 | 6 | 7 | 4 | 3 | 3 | 2 | 13 | 4 |
| Omar shortlists | 25 | 12 | 6 | 6 | 5 | 3 | 3 | 2 | 13 | 4 |

The eight category counts and six department counts each summed to the total. **Other** remained visible at zero in this scenario. Archived records count toward the portfolio total and appear separately from the five forward stages. The latest eight public submissions, stage changes and comments form the activity list. The community dashboard continued to show the latest public stage.

## Decision rules

All five new endpoints require `X-Demo-Persona: manager`. The server resolves the reviewer from SQLite. The header is a local demonstration switch and provides no production identity guarantees. Owner choices are included in the restricted review response. Every manager write supplies the current `expected_version`. The API holds an immediate write transaction while checking the version, validating prerequisites and persisting changes. A stale write returns 409 and the interface offers a reload.

| Operation | Required input and restrictions |
|---|---|
| Start review | Move a Submitted idea to Under Review. |
| Score or revise | Only while Under Review. Four integer ratings from 1 to 5, a rationale and High, Normal or Low priority. The API rejects incomplete submissions, unexpected identity fields and invalid ratings. |
| Shortlist | Complete human scorecard and a decision reason. This freezes the evaluation. |
| Launch pilot | Existing user as owner, test objective and a valid calendar review date. |
| Implement | Only from Pilot. Require a recorded outcome or implementation note. Retain the pilot information. |
| Archive | Require a reason and a currently active stage. Implemented and Archived ideas are final. |

A manager's own submission stays pending for another reviewer. With a single manager persona, the app blocks all self-directed review decisions, including starting review and archiving. The public timeline omits the private notes, scores, rationale, priority, pilot plan and outcome. The API returns 403 for prohibited actors.

The queue defaults to oldest unreviewed submissions first. Analytics links open the corresponding queue filters. The prioritization list orders completed reviews by human priority, total descending and then oldest submission. Selecting a matrix position reveals the matching titles. Both axes run from 1 to 5. A score of 4 or 5 is treated as high for quadrant shading, with 1–3 in the lower band. Raw scores remain unchanged. Unevaluated ideas are linked separately. Neither matrix position nor votes change a human decision.

## Test evidence

- **21 backend tests passed.** The suite used disposable databases and local HTTP servers. It checked repeat initialization, access control, privacy, score limits, self-review, all eligible archive exits, pilot prerequisites, implementation, revision and persistence after restart. Two competing writes produced one successful change and one conflict. A deliberately rejected history insert rolled back the stage and version together.
- **14 Chrome tests passed.** The suite ran the ten contribution and shell checks plus four management scenarios. It tested the complete walkthrough, filtered navigation, coincident points, stale-score recovery, ownership restrictions and keyboard-accessible native controls. A separate proposal reached Implemented and a different proposal was archived.
- **TypeScript and the Vite production build passed.** The management bundle loads on demand. Recharts 3.11.3 renders the distributions, with react-is 19.3.1 matching React. The existing schema supported the workflow without a new migration.
- **Visual review** covered 1366 × 768 and 390 px captures. Layout checks also passed at 1024, 768 and 320 px. The laptop view fits all four scores, priority, rationale and the save action alongside the proposal.
- **Working data** retained the same SHA-256 checksum before and after verification. Tests, screenshots and rehearsals used independent temporary databases. No AI service was called.

## Screenshots

| View | Desktop | Narrow screen |
|---|---|---|
| Analytics | [Overview](screenshots/phase-4/overview-1366x768.png) · [Full activity](screenshots/phase-4/overview-full.png) · [After shortlist](screenshots/phase-4/overview-after-1366x768.png) | [Overview](screenshots/phase-4/overview-mobile.png) |
| Review queue | [Default](screenshots/phase-4/review-queue-1366x768.png) · [Combined filters](screenshots/phase-4/queue-filtered-1366x768.png) | [Queue](screenshots/phase-4/queue-mobile.png) |
| Individual review | [Completed scorecard](screenshots/phase-4/scorecard-1366x768.png) · [Full review](screenshots/phase-4/scorecard-full.png) | [Scorecard](screenshots/phase-4/scorecard-mobile.png) · [Pilot review](screenshots/phase-4/review-mobile.png) |
| Decisions | [Shortlist](screenshots/phase-4/workflow-1366x768.png) · [Saved private decision](screenshots/phase-4/shortlisted-full.png) · [Pilot launch](screenshots/phase-4/pilot-1366x768.png) · [Employee history](screenshots/phase-4/employee-history-1366x768.png) | |
| Prioritization | [Matrix](screenshots/phase-4/matrix-1366x768.png) · [Overlapping ideas](screenshots/phase-4/matrix-selection-1366x768.png) | [Matrix](screenshots/phase-4/matrix-mobile.png) |

Mobile captures were taken after additional tests of pilot completion, archiving and manager submission. Their counts reflect those actions.

## Limitations and approval gate

- Anyone using the local demo can switch personas. A second independent reviewer is unavailable.
- Filters operate on a prototype-sized portfolio. The management queue returns the full matching set. Refresh a tab to see another tab's changes.
- The saved scorecard is the current assessment. Stage history is append-only. There is no version-by-version scorecard archive.
- Challenge creation, semantic search, embeddings and Groq remain deferred. The layout reserves room for future analysis without displaying simulated outputs.

**Stop after Phase 4.** Phase 5 requires explicit approval.
