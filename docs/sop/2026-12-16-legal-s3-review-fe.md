# SOP: Legal slice 3 FE L3-1, Contract review page

**What shipped.** `/legal/review` and `/legal/review/{id}` on the real API: a contracts list with the PRD empty state, a
"Review a contract" drawer (upload a PDF or DOCX, or pick from Documents), the review page (polling, findings, a text
pane with the quoted clauses highlighted, footer counts, disclaimer, re-run, rename, archive, delete, history), the
"Contract review" tab back in the Legal nav, and the `legal.contract.flagged` notification link. PR:
`feature/legal-s3-review-fe` to `develop` (see the PR for the number). API: L3-B #280 (`0115_legal_contracts`). Closes
the FE halves of gap rows 33 to 38 and 40 in `docs/checklist/legal-prd-gaps.md`.

## Why
The old review page was a mock (hard-coded findings, `fileUploaded = true` "for demo", toast-only upload) and the route
had been redirecting to `/legal` since the Legal FE pass. API L3-B now creates contracts, queues an AI review and serves
findings. Contract: `cofoundaz-api/docs/fe-integration-guide-legal-contracts.md` (live captures).

## How
- **Text pane, not a PDF viewer (D-LEG-26).** The review carries `extracted_text`; `highlightSegments()` in
  `lib/legal-review.ts` collapses whitespace runs, finds each finding's `excerpt`, and maps the match back to the
  original offsets (the API's quote is exact after whitespace collapse, and the PDF text has line breaks mid-clause).
  Only non-null excerpts are highlighted, an overlap with a more serious finding is skipped (never merged), and
  `excerpt_unverified: true` shows "We could not find this text in the contract." Clicking a highlight scrolls to its
  finding; "Show in the contract" does the reverse.
- **Never "safe to sign" (D-LEG-29).** The API's `disclaimer` is shown under every result and every failure. Zero
  findings uses the design's copy ("No issues flagged. That does not mean this contract is safe to sign ..."). Counts in
  the footer and list chips are the server's `counts`, never recounted.
- **Upload is two calls.** `POST /documents/files` (15 MB, sniff, scan) then `POST /legal/contracts {file_id, source:
  "upload"}`. A 409 `FILE_NOT_CLEAN` is retried five times, 2 s apart, with "Still checking this file for viruses",
  before showing it. The picker gate (`contractFileProblem`) refuses non PDF/DOCX before uploading; the API still decides
  by bytes. "Pick from Documents" lists rich documents and only clean PDF/DOCX files.
- **Polling.** While `latest_review.status` is `queued` or `running`, the detail page reloads every 2 s for up to 90 s
  (a ref holds the start per review id + job id; each reload re-arms the timer), then shows "Still working. We will
  notify you when it is done." with a "Check again" button.
- **Errors.** API messages are shown as returned (`CONTRACT_NO_TEXT`, `CONTRACT_TOO_LONG`, `CONTRACT_UNSUPPORTED_TYPE`,
  `RATE_LIMITED`); two are rewritten per the guide: `AI_BUDGET_EXHAUSTED` says there "isn't enough AI allowance left
  today to review this contract" (not "used up", because the API reserves the worst case), and `FILE_NOT_CLEAN`.
  Failed reviews map `error` to copy (`output_truncated` uses the guide's text) with a **Run review** button.
- **Re-run** on unchanged text returns `deduplicated: true`: the toast says nothing changed and nothing was spent.
- **Roles.** Writers (founder, team member) get the drawer, edit, archive, delete and re-run. The legal advisor gets
  the scoped list (only contracts on a request naming them, server-side), a read-only review, and "Open the request"
  instead of "Open original" (advisors have no Documents access). Other roles never reach `/legal` (shell guard), and a
  403 still renders the shared forbidden block. Any 404 is "This contract isn't available".
- **Open original.** A file opens the Documents `FileViewer` (wrapped in the Documents toast provider it needs); a rich
  document links to `/documents/{id}`.
- **Rejected:** coordinate highlighting in a PDF (D-LEG-26); counting findings client-side; a separate "deduplicated"
  screen (the existing review simply opens); hiding the tab until L3-2 (the brief asked for each tab with its slice).

## What's involved
| Area | Files |
|---|---|
| API client | `lib/api/legal-contracts.ts` (types from the captures, 7 calls) |
| Display helpers | `lib/legal-review.ts` (copy, labels, highlight mapping, file gates) |
| Pages | `app/(dashboard)/legal/review/page.tsx` (list), `review/[id]/page.tsx` (review) |
| Drawers | `app/(dashboard)/legal/_components/ReviewForms.tsx` (`NewReviewDrawer`, `EditContractDrawer`) |
| Nav | `app/(dashboard)/legal/layout.tsx` ("Contract review" tab) |
| Notification | `lib/legal-format.ts` `legalNotificationHref` (`legal.contract.flagged` to `/legal/review/{contract_id}`) |

No new dependencies, no API change.

## Verification
- Unit: `lib/legal-review.test.ts` (highlight mapping on the guide's verbatim text, overlap and missing quotes, copy,
  failure states, file gates), `app/(dashboard)/legal/review/review-pages.test.tsx` (empty state, list, archived filter,
  roles, upload, client and API refusals, budget copy, detail render, zero findings, polling, re-run dedupe, delete,
  archive, advisor read-only, 404), `lib/legal-format.test.ts` (notification link).
- Live every-control walk at 1440 and 375 for founder, team member, legal advisor, mentor and another workspace's
  founder: `docs/checklist/legal-s3-review-fe-walk.md` (script and screenshots in `legal-s3-review-fe-walk-evidence/`).

## Operate / roll back
Revert the PR. The route then redirects to `/legal` again and nothing else depends on it (FE L3-2 and L3-3 build on it).

## Follow-ups
- FE L3-2 (Templates) and L3-3 (Send to my legal advisor, Accept & continue to signature, the advisor's AI review panel)
  build on this page.
- 409 `FILE_NOT_CLEAN` retry and the 429 budget path are unit-tested only: the local scanner is stubbed `clean`, and the
  shared API's allowance was not spent on purpose.
