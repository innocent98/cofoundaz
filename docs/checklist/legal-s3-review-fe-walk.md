# Legal slice 3 FE L3-1 (Contract review): every-control walk

**Result: 92 / 92 checks pass** (46 at 1440, 46 at 375), 2026-12-16, on branch `feature/legal-s3-review-fe`
(FE `next dev` on :3000, the shared local API on :8000 at API develop `aafed796`, migration `0115`).

| Role | Account | Checks (both widths) |
|---|---|---|
| F | founder, workspace A | 62 / 62 |
| TM | team member, workspace A | 8 / 8 |
| LA | legal advisor, workspace A (sees only contracts on requests naming them) | 10 / 10 |
| M | mentor, workspace A (denied role) | 6 / 6 |
| X | founder of workspace B (empty state, cross-workspace id) | 6 / 6 |

Accounts are placeholders made by `legal-s3-review-fe-walk-evidence/seed.py` over the real signup, verify, onboarding
and invite routes; credentials stay in a scratch `walk-accounts.json` and are never committed.

**How to re-run.** `WALK_DIR=<scratch> <api venv>/bin/python seed.py`, then with `next dev` on :3000:
`WALK_DIR=<scratch> PW_PATH=<worktree>/node_modules/playwright node walk.cjs 1440` and `... 375`.
Evidence: `walk-1440.log`, `walk-375.log`, `walk-*.json`, screenshots `*-1440.png`, `*-375.png`.

**Not exercised live** (unit-tested instead): `FILE_NOT_CLEAN` (the local scanner always passes a file), the 429
allowance path (it would spend the shared database's AI allowance), `output_truncated` from a real model (the local
model returned a full result for the 90-page PDF; the drawer's too-long refusal was walked).

**Every check**

| Role | Check | 1440 | 375 |
|---|---|---|---|
| X | empty state reads "Never sign blind again." with a Review a contract CTA | PASS | PASS |
| X | touch targets 44px, no horizontal scroll (empty state) | PASS | PASS |
| F | Legal tabs include "Contract review"; it opens /legal/review and is marked current | PASS | PASS |
| F | drawer: Upload and Pick from Documents tabs, drop zone copy "Drop a contract here: PDF or DOCX" | PASS | PASS |
| F | Start review with no file: "Choose a PDF or DOCX to review." and nothing sent | PASS | PASS |
| F | a CSV is refused in the browser: "A contract review needs a PDF or a DOCX." | PASS | PASS |
| F | scanned PDF: upload then 422 CONTRACT_NO_TEXT message shown in the drawer | PASS | PASS |
| F | over-long PDF: 422 CONTRACT_TOO_LONG message, no offer to review part of it | PASS | PASS |
| F | touch targets 44px in the drawer | PASS | PASS |
| F | Cancel closes the drawer | PASS | PASS |
| F | upload partner-nda.pdf with other party: opens /legal/review/{id} with a toast | PASS | PASS |
| F | while queued or running: "Reading the contract. This usually takes under a minute." (or already done) | PASS | PASS |
| F | review finishes by polling alone (no reload) within 90 s | PASS | PASS |
| F | header: title, "With Example Partner Inc", Uploaded, Added date | PASS | PASS |
| F | findings: severity chip, category, title, explanation, "What you could ask for" | PASS | PASS |
| F | footer "{n} findings · {h} high risk." matches the API counts | PASS | PASS |
| F | disclaimer shown verbatim under the findings | PASS | PASS |
| F | contract text pane shows the extracted text; highlights = verified excerpts found in it | PASS | PASS |
| F | "Show in the contract" scrolls the highlight into view (or no verified quote to show) | PASS | PASS |
| F | no em or en dashes, never "all clear" / "no risk" / "safe to sign" | PASS | PASS |
| F | Open original opens the file viewer; Close shuts it | PASS | PASS |
| F | Run review again on unchanged text: toast "Nothing changed since the last review" | PASS | PASS |
| F | Review history opens and lists the review with its state | PASS | PASS |
| F | Edit details: rename and clear the other party, saved and shown | PASS | PASS |
| F | Edit details: an empty title is refused in the form | PASS | PASS |
| F | touch targets 44px, no horizontal scroll (detail) | PASS | PASS |
| F | Archive: chip "Archived", list hides it, "Show archived" brings it back, Unarchive restores | PASS | PASS |
| F | DOCX upload with a title: review opens and finishes | PASS | PASS |
| F | list: rows show the review state chip and the other party | PASS | PASS |
| F | Pick from Documents lists only clean PDF and DOCX files (no CSV, no images) | PASS | PASS |
| F | picking the already-reviewed NDA opens the same review with "already reviewed" (no new spend) | PASS | PASS |
| F | Delete review: confirm says the file stays in Documents; row leaves the list | PASS | PASS |
| F | an unknown contract id shows "This contract isn't available" | PASS | PASS |
| TM | sees the founder's contracts and the Review a contract button | PASS | PASS |
| TM | detail has every write control (Edit details, Archive, Delete review, Run review again, Open original) | PASS | PASS |
| TM | Edit details: team member sets the other party | PASS | PASS |
| TM | touch targets 44px, no horizontal scroll | PASS | PASS |
| LA | before any request names them: "Nothing to review yet", no write controls | PASS | PASS |
| LA | after a request names them, the list shows that contract only | PASS | PASS |
| LA | detail is read-only: findings, footer and disclaimer, no write controls | PASS | PASS |
| LA | "Open the request" goes to the advisor request (no Documents link) | PASS | PASS |
| LA | touch targets 44px, no horizontal scroll | PASS | PASS |
| M | list: the shell role guard says "You don't have access to this page.", no Review a contract | PASS | PASS |
| M | detail by id: denied, no findings shown | PASS | PASS |
| M | the API itself refuses the mentor: GET /legal/contracts 403 FORBIDDEN | PASS | PASS |
| X | another workspace's contract id: "This contract isn't available" | PASS | PASS |
