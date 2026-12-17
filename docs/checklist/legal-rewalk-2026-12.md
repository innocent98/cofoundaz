# Legal & Compliance: full every-control re-walk (2026-12)

**Date:** 2026-12-17. **Branch walked:** `feature/legal-s3-foldins-fe` (PR #313) = FE `develop` `92eb4df` (Legal slice 1,
slice 2, slice 3 FE L3-1 to L3-3 #306-#308 and the hub `?` hints #311) plus FE L3-4. Served by `next dev` on :3000
with the dev proxy to the shared local API on :8000 (API develop `69cf0eb8`, migration `0116_legal_foldins`; model
stub). Scripted with Playwright against the real UI, one browser context per role, results checked against the raw
API where the check says so. Widths **1440** (1440x900) and **375** (375x812).

**Verdict: every control on every Legal tab works for every role at both widths, with two real FE defects found and
fixed in PR #314 (re-checked live), and no data or permission leak.** The legal advisor gets no write control
anywhere and the API refuses their writes (403); the two denied roles get the shell guard on all six Legal routes and
403 from every Legal read.

| Area (script) | 1440 | 375 | Roles |
|---|---|---|---|
| Tab row + six `?` hints, Formation, IP tracker, Compliance (slice 1), Advisor requests (slice 2), denied roles (`legal-rewalk-2026-12-evidence/core/walk.cjs`) | 95 / 95 | 92 / 95 (3 = defect R2, fixed in #314) | F, TM, LA, M, A |
| Contract review (L3-1 walk, re-run) | 46 / 46 | 46 / 46 | F, TM, LA, M, X |
| Templates (L3-2 walk, re-run) | 26 / 26 | 26 / 26 | F, TM, LA, M |
| Documents hand-offs: send to advisor, accept to signature, advisor's AI review (L3-3 walk, re-run) | 23 / 23 | 23 / 23 | F, TM, LA, M |
| Company details, filing owners, linked documents, assignment notification (L3-4 walk, `legal-s3-foldins-fe-walk.md`) | 40 / 40 | 40 / 40 | F, TM, LA, M, X |
| **Total** | **230 / 230** | **227 / 230** (3 fails = R2, fixed in #314) | |

Roles: F founder, TM team member, LA legal advisor, M mentor and A accountant (the denied roles), X founder of a second
workspace (cross-workspace isolation and empty states). One workspace for F/TM/LA/M/A, placeholder accounts from
`legal-s3-foldins-fe-walk-evidence/seed.py` plus `core/add_accountant.py` (the removed second team member re-invited as
an accountant; signup was rate limited for an hour, so no new accounts). Credentials stay in a scratch file, never
committed.

## Defects

| # | Where | What | Status |
|---|---|---|---|
| R1 | Every Legal list (`hooks/useLegalResource.ts`); seen on IP tracker | A save's `reload()` kept the loader from before a filter change. Change a filter while a save is in flight and the save's unfiltered refetch replaced the filtered rows (Type = Patent listed trademarks and domains) until the next filter change. Also applies to the new Compliance owner filter | **Fixed in #314** (`reload` reads the newest loader); unit test fails before, passes after; live re-check `fix-recheck/fixcheck.log` (fails without #314, passes with it) |
| R2 | Advisor requests list at 375 | The phone card's subject link (the way into a request) was 24px tall | **Fixed in #314** (`min-h-11`); unit test; live re-check 44px |

No API-side defect found.

## What was walked

**Tab row and hints (F, LA at both widths; TM count).** Six tabs (Formation, Templates, Contract review, IP tracker,
Compliance, Advisor requests), each with a "What is ...?" button. Each hint opens its tooltip with the exact sentence
from `lib/hub-tab-hints.ts`, closes on Escape and never navigates; each tab opens its route and is `aria-current`.
44px, no dashes, no horizontal scroll at 375.

**Formation (F, TM, LA).** Jurisdictions come from the API (Nigeria, Delaware, USA). For both jurisdictions every step
ticks and unticks; ticking all shows "All formation steps marked done", unticking one hides it; progress text tracks.
Disclaimer and estimates note show. TM ticks; LA sees read-only steps (no checkbox role). Company details card: the
L3-4 walk.

**IP tracker (F, TM, LA).** Add asset: "Enter a name.", "Enter a jurisdiction.", create offers Drafting and Filed only;
trademark with renewal date and a filed patent saved with toasts; Type and Status filters; Edit to Registered; Delete
with Cancel then confirm. TM adds a domain. LA: no Add, Edit, Delete or Update renewal.

**Compliance (F, TM, LA).** Add filing: "Enter what is being filed." and "Pick a due date."; four Repeats options;
monthly VAT return; a filing due yesterday raises the overdue banner and chip; status chips; due date range and Clear
dates; Edit; Attach proof ("Choose a file first." then a PDF), Download proof (file arrives), Replace proof; Mark done
on a monthly filing says the next one is added and the toast names it; calendar Calendar / Next / Previous / Today;
Delete says the proof goes too, Cancel then confirm. TM adds a filing and marks it done with proof. LA: read only, and
the API refuses a filing (403). Owners, owner filter and linked documents: the L3-4 walk.

**Advisor requests (F, TM, LA).** New request: per-field refusals, advisor picker lists legal advisors only, picking a
document offers "Review of {title}"; send opens the detail; "Write a comment first." then a comment posts; a second
request is cancelled (Keep request keeps it, confirm cancels with the toast); status filter Cancelled. TM sees the
request and New request. LA: no New request; comments (request moves to In review); Upload reviewed draft refuses an
`.exe` and returns a PDF ("Draft returned. The founder has been notified."); F then sees Returned and Download.

**Contract review, Templates, hand-offs.** The L3-1, L3-2 and L3-3 walk scripts re-run unchanged on this branch, with
the same coverage their walk docs list (upload and pick, no-text and too-long refusals, polling, findings, filters,
rename, archive, delete, re-run, LA scoping, generator drawer and Generate, Send to my legal advisor, both D-LEG-27
confirmations, routing to e-signature, the advisor's AI review panel).

**Denied roles (M, A).** All six Legal routes show "You don't have access to this page." with no Legal tabs; the API
returns 403 for compliance items, IP assets, advisor requests, entity and templates.

## Not exercised live

Same as the slice walks: a review still running at Accept, a `skipped_budget` review, a blocked scan, an outside
signer completing a signature, a trashed linked document, the scheduler's due/overdue reminders. All unit-tested.

## Script notes (not product bugs)

Waits fixed during the run: the list renders twice (phone cards and a table), so text lookups take the visible one;
an earlier "IP asset added." toast could still be up, so the second add waits for its row; the jurisdiction list is
read after it loads. The AI drawer has its own `role=tooltip`, so the hint check filters by the hint's text.
Contract review is capped at 20 reviews an hour per workspace (D-LEG / API L3-B); the 375 hand-offs run waited for the
window.

## Evidence and re-run

`legal-rewalk-2026-12-evidence/`: `core/` (script, `add_accountant.py`, logs, JSON, screenshots), `review/`,
`templates/`, `handoffs/` (logs, JSON, screenshots from the re-run slice scripts), `fix-recheck/`. Re-run: seed as in
the L3-4 walk, `add_accountant.py`, the fixtures from `legal-s3-review-fe-walk-evidence/seed.py`, then each script with
`WALK_DIR=<scratch> PW_PATH=<worktree>/node_modules/playwright node walk.cjs 1440|375` (`WALK_RUN` for a repeat on the
same accounts).
