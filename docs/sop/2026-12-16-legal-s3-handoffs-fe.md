# SOP: Legal slice 3 FE L3-3, contract hand-offs

**What shipped.** The two hand-off buttons on a contract review now do real work instead of a toast (gap row 39):
**Send to my legal advisor** opens a drawer that creates an advisor request pointed at the contract, and
**Accept & continue to signature** accepts the contract and routes to the e-signature page for its PDF. The advisor
sees the AI review on the request. PR: `feature/legal-s3-handoffs-fe` to `develop`, **stacked on FE L3-2**
(`feature/legal-s3-templates-fe`, itself on L3-1), because it edits the review page and docs those slices add. API:
L3-C #281 (`fe-integration-guide-legal-generate-handoffs.md` §3 to §5).

## Why
PRD 13.4 routes a reviewed contract either to the founder's legal advisor (13.6) or to signature (Module 18). The
mock only toasted. D-LEG-27 asks for two separate confirmations before signing: one for high risk findings, one for a
version nobody reviewed. D-LEG-29: nothing ever says "safe to sign".

## How
- **The API drives the confirms.** Accept posts `{}` first. A 422 `HIGH_RISK_NOT_ACKNOWLEDGED` (carrying `high`) opens
  the high risk dialog: a checkbox "I have read the high risk findings" enables "Continue to signature", and the call
  is resent with `acknowledge_high_risk: true`. A 422 `CONTRACT_NOT_REVIEWED` (carrying `review_status`) opens a
  different dialog, worded for no review, a running review, a failed one or one skipped for allowance, with "Run
  review" (unless one is running) and "Continue without a review" (`acknowledge_unreviewed: true`). Flags already
  given are kept, so the two gates can follow each other. The FE never decides on its own that a contract is risky.
- **PDF only.** A DOCX gets the API's own 422 message on the card; nothing converts it.
- **Scan wait.** When `file_scan_status` is not `clean`, "Preparing the PDF for signing" shows and the file is polled
  every 2 s for up to 30 s, then routes anyway (the signing page has its own scan state).
- **Safe routing.** `sign_path` is followed only if it matches `/documents/signatures?file=<id>`; anything else shows
  "Couldn't open the signing page" (defence against a bad redirect).
- **State on the page and list.** Accepted, Awaiting signature and "Signed {date}" chips; a writer sees "Sent to your
  legal advisor: open the request" once `advisor_request_id` is set. Archived contracts offer no hand-off.
- **Send to my legal advisor.** Picker lists only `legal_advisor` members, note optional, subject fixed as
  "Review: {title}", and the drawer says the advisor will also see the AI review. A 422 on `file_id`/`document_id`
  (file not scanned clean) shows on the form. Success opens the new request.
- **Advisor side.** A request with `contract_id` shows an "AI review" panel (overview, findings with severity,
  counts, disclaimer, "Open the full review"). A 404/403 (link removed, request cancelled) shows nothing.
- **Rejected:** client-side risk checks; one merged dialog for both gates (D-LEG-27 asks for two); converting DOCX.

## What's involved
| Area | Files |
|---|---|
| API client | `lib/api/legal-contracts.ts` (`sendToAdvisor`, `acceptContract`, `getFileScanStatus`, `signature`), `lib/api/legal.ts` (`contract_id` on requests) |
| Copy and helpers | `lib/legal-review.ts` (`highRiskQuestion`, `unreviewedBody`, `safeSignPath`, `signatureChip`, scan constants) |
| Hand-off UI | `app/(dashboard)/legal/_components/ContractHandoffs.tsx` (`HandoffActions`, two dialogs, `RequestAiReview`), `RequestForms.tsx` (`SendToAdvisorDrawer`) |
| Pages | `app/(dashboard)/legal/review/[id]/page.tsx` (state line, hand-off card), `review/page.tsx` (state chip), `requests/[id]/page.tsx` (AI review panel) |
| Tests | `_components/ContractHandoffs.test.tsx` (12), `lib/legal-review.test.ts` (hand-off copy) |

## Verification
- Unit: the two dialogs are distinct and resend with the right flags, Run review hands back, scan wait then route,
  DOCX message, unsafe `sign_path` refused, archived offers nothing, advisor picker filters and form errors, AI review
  panel renders and hides on 404.
- Typecheck and lint clean. Live walk: `docs/checklist/legal-s3-handoffs-fe-walk.md`.

## Operate / roll back
FE only; revert the PR. The API endpoints stay and are harmless unused.

## Follow-ups
- The signing page does not yet read back into the contract beyond the `signature` chip (API sets it on completion).
