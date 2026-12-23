# Phase 3 review · Idea contribution and collaboration

**Ready for approval.** Salma Hassan and Omar Nabil can discover, submit and track ideas, participate in open challenges, comment and upvote other authors. All records and people are fictional. Migration 002 adds **Other** to existing category lists. No new dependency or AI service was needed. [Startup, code map and API contracts](../README.md) · [Approved product plan](phase-1-plan.md)

## Manual walkthrough

Use the [temporary rehearsal](http://127.0.0.1:4180/) to keep the 24 original ideas intact. If that session has ended, [start another rehearsal](../README.md#try-the-workflows-without-changing-the-baseline) and open the URL printed in PowerShell. Use that same tab throughout. The [development app](http://127.0.0.1:5173/) writes to the persistent database.

### Find a proposal

1. Choose **Salma Hassan** in the top-right menu. Check the dashboard for 24 ideas, 12 contributors, six departments and three challenges. Open a recent idea to see its proposal and public timeline.
2. Select **Explore Ideas**. Try the next page, **Oldest first**, then **Most upvoted**. On a fresh seed, *Locate clusters of last-gasp events* ranks first by votes.
3. Search for `tamper seal`. Choose **Manufacturing and quality**, **Quality**, **Under Review** and **Catch packing errors before dispatch**. Turn on **My Ideas**. Only *Flag missing seals before dispatch* should remain. Open it, then use the back link above its title. The filters stay selected. Click **Clear all** for all 24 ideas.
4. Return to **Dashboard**. Open the packing challenge in the spotlight, then *Match meter serials to cartons at first packing*. Look for four public stages and three comments. Use **Back to challenge**.

### Submit as Salma

1. Select **Submit Idea** on the packing challenge. Expect **Quality**, **Manufacturing and quality** and the packing challenge to be selected. Submit the empty form once to inspect validation.
2. Enter this fictional example.

| Field | Example to paste |
|---|---|
| Idea title | Recheck replacement carton labels after meter rework |
| Problem or opportunity | A replacement label can be attached to the wrong carton after the initial packing check. |
| Proposed solution | Rescan the device serial and replacement label at the rework exit. Route mismatches to the quality lead. |
| Expected benefits | Catch mismatches before dispatch and retain a traceable record for Quality. |

3. Click **Dashboard** or try to switch personas. Cancel the discard prompt and confirm the draft remains.
4. Click **Submit Idea**. The saved detail should identify Salma as author and show one **Submitted** event. Salma cannot upvote it. Reload and check that the same proposal remains.
5. Return to the dashboard. Expect 25 ideas, 12 contributors and four packing ideas. **My Ideas** now lists three proposals. Open the saved proposal and follow its challenge link to verify the fourth submission.

### Collaborate and switch roles

1. Select **Omar Nabil** from the persona menu. Open Salma's new idea from **Recent ideas**. Click **Upvote idea**, **Remove upvote** and **Upvote idea** again. The count should go from zero to one, back to zero and end at one.
2. Enter `Could the quality lead also check reprint authorization before releasing the carton?` and click **Post comment**. Confirm Omar's name and timestamp. Reload and check that the comment and vote persist. The Explore card should show one vote and one comment.
3. Open **Submit Idea** from the sidebar. Confirm the default department is **Engineering**. Select the packing challenge. Use the following second example.

| Field | Example to paste |
|---|---|
| Idea title | Capture the quality lead decision at the rework station |
| Problem or opportunity | Supervisors must search paper notes to check whether a replacement label was released. |
| Proposed solution | Record the release decision with the replacement serial and supervisor initials at the rework station. |
| Expected benefits | Help the next shift identify which cartons still require a release decision. |

4. Submit. Confirm Omar cannot vote for his own idea. **My Ideas** shows one proposal for Omar. The dashboard now shows 26 ideas, 13 contributors and five packing submissions.
5. Switch back to Salma. Open Omar's proposal. Upvote, remove the vote and try posting spaces alone. Then post `Please include the shift handover reference.` and reload.
6. In **Challenges**, open *Complete field work with poor connectivity*. The three existing ideas remain accessible. There is no submission action. Visiting `/submit?challenge_id=3` on the same site shows an unavailable challenge that must be removed or replaced.
7. Search for *Offline optical-read checklist* (Implemented) and *Grid alert wallboard* (Archived). Neither permits votes or new comments. Open `/manage` as Salma to verify redirection to the dashboard. Only Omar can access **Manage Innovation**, which remains a preview.

### Check the Other category

After the walkthrough, choose **Submit Idea** and select **Other** for a proposal outside the seven named categories. Leave the challenge blank, complete the text fields and submit. Confirm the saved idea displays **Other**. Switch personas and choose **Explore Ideas → Category → Other**. The proposal should remain in the filtered results after reload. A clean demo starts with no ideas under **Other**. Challenge creation remains deferred.

## Verification results

| Check | Result |
|---|---|
| Backend | 15 of 15 tests passed, including the existing database upgrade and both personas saving and filtering **Other** ideas across a restart. Temporary SQLite files and real loopback HTTP requests exercised reads, writes, validation and permissions. |
| Browser | 10 of 10 tests passed in Chrome against a production build, a temporary API and a separate seeded database. No unexpected browser request origins or uncaught page errors were observed. |
| TypeScript and production build | `tsc --noEmit` and `vite build` both passed via `npm.cmd run build`. |
| Submission recovery | Four simultaneous requests with the same author and token produced one 201 and three 200 responses, one idea ID and one initial event. A browser test dropped the first response after commit. Retrying the preserved form returned the same record. Changing a saved token's content returned 409. |
| Authorization and privacy | Missing and invalid write personas returned 403. Forged identity fields returned 422. Self-votes returned 403. Implemented and Archived writes and closed challenge submissions returned 409 for both roles. Public detail responses for both personas excluded private review fields. |
| Collaboration | Repeated vote and removal requests kept correct counts. Comments survived restart and rendered pasted markup as text. Browser and API tests reconciled detail, list, challenge and dashboard counts. |
| Local checks | The development app and temporary rehearsal both returned ready database health, a 24-idea baseline, 403 for Employee management access and the expected manager preview. The rehearsal also started and closed independently. |

Run the [test commands](../README.md#test-and-build) to reproduce the checks. All automated writes target disposable databases. The Chrome suite captures the sequence in order.

### Database checks

The clean fixture passed the exact seed check, SQLite integrity check and foreign key check. Its 13 users include 12 distinct idea authors, with six departments, eight categories, three challenges with three ideas each, 107 votes, 26 comments, 12 evaluations and 63 public stage events. There were no embedding records or AI results in the baseline.

The category upgrade preserved all preexisting rows in the working and rehearsal databases. Both passed integrity and foreign key checks. The working copy already contained 27 comments at migration time, so the exact clean fixture check reports a difference. Preserve local contributions when checking an active database.

| Isolated checkpoint | Ideas | Authors | Submitted | Under Review | Shortlisted | Pilot | Implemented | Archived | Packing ideas |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Clean seed | 24 | 12 | 6 | 6 | 4 | 3 | 3 | 2 | 3 |
| Salma submits and retries | 25 | 12 | 7 | 6 | 4 | 3 | 3 | 2 | 4 |
| Omar submits a second idea | 26 | 13 | 8 | 6 | 4 | 3 | 3 | 2 | 5 |

A new submission creates the existing schema's pending indexing marker in the same transaction as the idea and history event. It contains no vector. No model or provider runs.

## Screenshots

All 26 PNGs are in [docs/screenshots/phase-3](screenshots/phase-3/). Desktop views use a 1366 × 768 viewport. Full-page captures include content below the fold. Seed dates are relative to the first initialization of each database.

| View | Desktop | Narrow screen |
|---|---|---|
| Dashboard | [Employee](screenshots/phase-3/employee-dashboard-1366x768.png) · [Manager](screenshots/phase-3/manager-navigation-1366x768.png) · [After submission](screenshots/phase-3/dashboard-after-submission-1366x768.png) | [390 px](screenshots/phase-3/mobile-390.png) |
| Navigation | [Employee sidebar](screenshots/phase-3/employee-navigation-1366x768.png) · [Persona menu](screenshots/phase-3/demo-persona-switcher-1366x768.png) · [Restricted preview](screenshots/phase-3/manager-workspace-1366x768.png) | |
| Explore Ideas | [Cards](screenshots/phase-3/explore-ideas-1366x768.png) · [Combined filters](screenshots/phase-3/combined-filters-1366x768.png) · [Other](screenshots/phase-3/other-category-1366x768.png) | [390 px](screenshots/phase-3/explore-mobile.png) |
| Idea detail | [Proposal](screenshots/phase-3/idea-detail-1366x768.png) · [Full discussion](screenshots/phase-3/idea-detail-full.png) | [390 px](screenshots/phase-3/idea-detail-mobile.png) |
| Challenges | [Directory](screenshots/phase-3/challenges-1366x768.png) | [390 px](screenshots/phase-3/challenges-mobile.png) |
| Challenge detail | [Open](screenshots/phase-3/challenge-detail-1366x768.png) · [Closed](screenshots/phase-3/closed-challenge-1366x768.png) | [390 px](screenshots/phase-3/challenge-detail-mobile.png) |
| Submit Idea | [Empty](screenshots/phase-3/submit-idea-1366x768.png) · [Filled](screenshots/phase-3/submission-filled-1366x768.png) · [Saved](screenshots/phase-3/submission-saved-1366x768.png) | [390 px](screenshots/phase-3/submit-mobile.png) |
| Collaboration | [Upvote](screenshots/phase-3/upvoted-1366x768.png) · [Posted comment](screenshots/phase-3/comment-posted-1366x768.png) · [Full record](screenshots/phase-3/comment-posted-full.png) | |

The visual review covered the desktop and narrow layouts. The manager label fits on one line, both dashboard shortcuts fit at laptop width, and the challenge objectives align. The form and proposal stack on narrow screens. A posted comment scrolls into view. The new pages passed horizontal overflow checks at 1024, 768, 390 and 320 px. Long select values can shorten with an ellipsis. Opening the list shows the full options.

## Limitations and approval gate

- The switcher is for a local demonstration. Anyone at the computer can select either role.
- Drafts and retry tokens live in the open form. Failed requests retain input. Confirming discard, reloading or closing the tab loses the draft. A deliberately new form gets a new token.
- Updates from a different tab require a refresh or a new visit. Comments are flat plain text. Only idea submission supports replay after a lost response. Check the discussion before retrying an uncertain comment.
- Search is keyword-based. Management actions, reporting, stage transitions, semantic retrieval and Groq remain deferred. No challenge administration was added.

**Stop at Phase 3.** Phase 4 requires explicit user approval.
