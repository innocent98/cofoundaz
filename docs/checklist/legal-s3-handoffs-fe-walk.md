# Legal slice 3 FE L3-3 (hand-offs): every-control walk

**Result: 46 / 46 checks pass** (23 at 1440, 23 at 375), 2026-12-16, on branch `feature/legal-s3-handoffs-fe`
(FE `next dev` on :3000, the shared local API on :8000 at API develop `aafed796`, migration `0115`).

| Role | Checks (both widths) |
|---|---|
| F founder | 32 / 32 |
| TM team member | 4 / 4 |
| LA legal advisor | 8 / 8 |
| M mentor (denied role) | 2 / 2 |

Accounts come from `legal-s3-review-fe-walk-evidence/seed.py` (placeholders; credentials stay in a scratch
`walk-accounts.json`). Two seeded workspaces were used, so no workspace went over the 20 reviews an hour limit:
the 375 run on workspace B, the 1440 run on workspace A. Each run creates its own contracts over the API (an uploaded
PDF NDA, a DOCX, a PDF that it archives, and a generated draft), then walks the UI.

**What was walked live**
- Send to my legal advisor: the drawer (advisor-only picker, fixed subject, "Your advisor will also see the AI review
  of this contract."), the "Choose a legal advisor." refusal, sending, the new request with its AI review panel, and
  the link back from the contract.
- D-LEG-27, high risk: Accept on the NDA (the local model gave 3 and 4 high risk findings) opens "High risk findings";
  Continue stays off until "I have read the high risk findings" is ticked; Go back accepts nothing; tick and Continue
  accepts and routes to `/documents/signatures?file=<the uploaded PDF>`. The Accepted chip shows on the page and list.
- D-LEG-27, not reviewed: the generated draft is edited in the Documents editor and saved, so its review no longer
  covers the text to sign. Accept opens the separate "This version has not been reviewed" dialog (never merged with
  the high risk one), with Run review and Continue without a review. Continuing exports a new PDF and routes to it; at
  1440 the "Preparing the PDF for signing" scan wait showed before the route.
- DOCX: Accept shows the API's own PDF-only message and stays on the page. Archived: no hand-offs, only the Unarchive
  guidance.
- Advisor: the AI review panel on the request (findings, counts, disclaimer), "Open the full review" read-only, and
  the API refuses accept and send for the advisor (403). Mentor: shell guard, API 403.

**Not exercised live:** a review still `queued` or `running` at Accept (the local model answers in about 50 ms), a
`skipped_budget` review (would spend the AI allowance), a scan that ends `blocked`, a 422 on `file_id` when sending
(the local scanner passes every file), and the Signed chip (needs a completed signature). All are unit-tested.

**Script fixes during the walk (not product bugs):** the high risk dialog's cancel button is "Go back", not "Cancel";
the list check now reads only visible rows (at 1440 the mobile cards are hidden). A text-free PDF is refused at
create (`CONTRACT_NO_TEXT`), so the not-reviewed path uses an edited draft instead.

**How to re-run.** Seed as in the L3-1 walk, then `WALK_DIR=<scratch> PW_PATH=<worktree>/node_modules/playwright node
walk.cjs 1440` and `... 375`. Evidence: `walk-*.log`, `walk-*.json`, screenshots.

**Every check**

| Role | Check | 1440 | 375 |
|---|---|---|---|
| F | "Next step" card shows both hand-offs and says accepting signs nothing | PASS | PASS |
| F | review page: no dashes, never "safe to sign", no horizontal scroll, 44px at 375 | PASS (n/a at desktop) | PASS |
| F | send drawer: advisor picker lists only legal advisors, fixed subject, "advisor will also see the AI review" note | PASS | PASS |
| F | send drawer: Send request with no advisor says "Choose a legal advisor." | PASS | PASS |
| F | send drawer: 44px at 375, no dashes | PASS (n/a at desktop) | PASS |
| F | Send request creates the advisor request, toasts and opens it; the request shows the AI review | PASS | PASS |
| F | contract page now links back: "Sent to your legal advisor: open the request" | PASS | PASS |
| F | Accept on a PDF with 3 high risk finding(s) opens the high risk dialog; Continue stays off until the box is ticked | PASS | undefined |
| F | high risk dialog: Go back closes it and nothing is accepted | PASS | PASS |
| F | high risk dialog: tick, Continue, contract accepted, routed to the signatures page for its PDF | PASS | PASS |
| F | accepted contract shows the Accepted chip on its page and in the list | PASS | PASS |
| F | founder edits the generated draft in Documents and saves it | PASS | PASS |
| F | Accept on the edited draft opens the separate not-reviewed dialog with Run review and Continue without a review | PASS | PASS |
| F | not-reviewed dialog: Continue without a review accepts and routes to signatures | PASS (exported PDF; scan wait shown) | PASS (exported PDF; scan wait shown) |
| F | Accept on a DOCX shows the API's PDF-only message and stays on the page | PASS | PASS |
| F | archived contract offers no hand-offs, only "Unarchive it" guidance | PASS | PASS |
| TM | team member sees both hand-offs | PASS | PASS |
| TM | 44px at 375 | PASS (n/a at desktop) | PASS |
| LA | advisor's request shows the AI review: findings, counts, disclaimer | PASS | PASS |
| LA | AI review panel: no dashes, never "safe to sign", 44px at 375 | PASS (n/a at desktop) | PASS |
| LA | "Open the full review" opens the contract read-only (no Next step) | PASS | PASS |
| LA | API refuses accept and send-to-advisor for the advisor (403) | PASS | PASS |
| M | mentor gets the shell guard and the API refuses accept (403) | PASS | PASS |
| F | Accept on a PDF with 4 high risk finding(s) opens the high risk dialog; Continue stays off until the box is ticked | undefined | PASS |
