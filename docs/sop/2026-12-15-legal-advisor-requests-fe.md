# SOP: Legal Advisor Requests FE (Module 13, slice 2)

**What shipped.** The Advisor requests screens on the real API: a list, a request page with the thread and the reviewed
draft, and a "new request" drawer. PR: `feature/legal-advisor-requests-fe` to `develop` (see the PR for the number).
API: #270 (migration `0113_legal_advisor_requests`). Closes gap rows 41 to 47 in `docs/checklist/legal-prd-gaps.md`
(row 39, "Send to my legal advisor", waits for slice 3).

## Why
Slice 2's API merged but `/legal/requests` redirected to `/legal`, so a founder could not ask a legal advisor to review a
document and an advisor had nowhere to see or answer a request. Contract:
`cofoundaz-api/docs/fe-integration-guide-legal-advisor-requests.md` (live captures).

## How
- **One page, two shapes.** The API returns a full shape to founder and team member (user ids, `comment_count`) and a
  narrow one to the named advisor (no user ids). Types are `WriterAdvisorRequest` and `AdvisorSideRequest`; the guard is
  `'advisor' in request`. The advisor view never reads an id, so nothing about other members can render.
- **404 is "not available", never an error.** The detail page turns any 404 (unknown id, not yours, other workspace,
  thread) into one "This request isn't available" block with a way back. A download 404 is a toast saying the document
  isn't available (a cancelled request, a file that stopped being clean). Mentor, accountant, consultant and investor
  never reach the page (the existing route guard for `/legal`); a 403 on the list still renders the shared forbidden block.
- **Documents are fetched with the bearer token**, never linked: `downloadAuthed()` in `lib/api/legal.ts` (the slice 1
  proof download now uses it too). The returned draft is a private file in the founder's Documents library, so the founder
  gets a link to `/documents`; the advisor sees the filename only (advisors have no Documents access).
- **Picker rules.** Advisors come from `GET /team/members` filtered to `legal_advisor`, labelled by name or email
  (founder and team member only get that list). Library documents and uploaded files are both offered; files only once
  `scan_status` is `clean` (the API 422s otherwise). A team with no advisor, or nothing to review, is told so and Send is
  disabled.
- **Copy.** "{Advisor} returned {doc} with {n} comments." (1 comment singular); a nameless advisor reads "Your legal
  advisor" (the notification's own fallback), the thread keeps the API's "A team member". Statuses map lowercase API
  values to labels in `lib/legal-format.ts`.
- **Refetch after the advisor's first comment** (it moves the request to In review and the response does not say so).
  A cancel or return updates the page from the response; a 409 reloads it and shows the API's message.
- **Notifications.** `legal.advisor_request.created` and `.returned` open `/legal/requests/{request_id}`
  (`legalNotificationHref`).
- **Rejected:** client-side filtering of the advisor's list (the API scopes it); polling the thread (a reload on post is
  enough for one thread); a per-version thread (D-LEG-13).

## What's involved
`lib/api/legal.ts` (types, calls, `downloadAuthed`), `lib/legal-format.ts` (labels, copy, links),
`app/(dashboard)/legal/requests/page.tsx` (list), `requests/[id]/page.tsx` (detail),
`legal/_components/RequestForms.tsx` (drawer, draft dialog), `RequestThread.tsx`, `ui.tsx` (`cancelLabel`, chip no-wrap),
`legal/layout.tsx` (tab restored). No config, env or migration.

## Verification
Unit tests: `lib/api/legal.test.ts`, `lib/legal-format.test.ts`, `legal/_components/RequestForms.test.tsx`,
`legal/requests/requests-pages.test.tsx`. Live every-control walk on a scratch API stack, 53 rows, all roles at 1440 and
375: `docs/checklist/legal-advisor-requests-fe-walk.md`. Opus review of the diff (document access, member emails, 404s,
upload and download paths): findings in the PR. CI on the pushed head.

## Operate / roll back
Revert the PR: the tab disappears and `/legal/requests` redirects to `/legal` again. The API and its data are untouched.

## Follow-ups
- Row 39 (contract review "Send to my legal advisor") is slice 3; the same `createAdvisorRequest` call serves it.
- The thread shows "A team member" for a nameless advisor (API label). A role badge on comments would read better, but
  the API does not send roles.
- Pre-filling the drawer from a Documents page ("Ask an advisor to review") needs a Documents-side entry point.
