# Legal Advisor Requests FE walk (2026-12-15)

Branch `feature/legal-advisor-requests-fe` (off develop `cfefbd5`), API develop `f06abb8d` (Legal slice 2, API #270,
migrations to `0113_legal_advisor_requests`). The shared local API stack was down, so this ran on a **scratch stack**:
own Postgres 16 and Redis 7 containers (`lar-pg`, `lar-redis`), own uvicorn on :8011 started from the API repo's develop
checkout with `EMAIL_BACKEND=file` and stub providers, Next dev on :3010 proxying to it (`API_PROXY_TARGET`). Users
were seeded over the real signup, verify, onboarding and invitation routes: one founder workspace (founder, team member,
two legal advisors, a mentor) and a second founder in another workspace. All accounts are throwaway `@resend.dev`
placeholders with a throwaway password, local only. Browser: the app's built-in pane at 1440 and 375, driving the real
UI; network calls were read back from the pane's request log. Screenshots: `legal-advisor-requests-fe-walk-evidence/`.

Roles: F founder, TM team member, LA legal advisor (named), LA2 second legal advisor, M mentor, X founder of another
workspace, S signed out.

## Result

**53 rows, 53 pass, 0 fail.** Fixed during the walk (all re-checked after the fix): the cancel dialog's dismiss button
read "Cancel" next to "Cancel request" (now "Keep request"); field errors in the new-request drawer stayed after the
field was fixed (now cleared on change); the status chip stretched full width on phones and "In review" wrapped to two
lines (now fixed width, no wrap); the "Open it in Documents" link was 37px high at 375 (now 44px).

Not exercised live (covered by unit tests, and in the API guide's own table as API-test-only): a 409
`REQUEST_COMPLETE` cancel race, a 409 `REQUEST_CANCELLED` or `FILE_NOT_CLEAN` on the draft upload (the scratch API has
the no-op virus scanner, so every upload is `clean`), a download 404 on a request cancelled while the page was open,
and a reviewed draft over 15 MB (checked client-side in a unit test, not uploaded).

## Founder, 1440

| # | Control | Evidence | Result |
|---|---|---|---|
| 1 | Tab "Advisor requests" in the Legal nav, opens `/legal/requests` | `f-1440-drawer.jpg` | ✅ |
| 2 | List loads real rows: subject, document, advisor, status, comment count | table row "Seed: check clause 7 / supplier-agreement.pdf / Legal advisor / REQUESTED / 0" | ✅ |
| 3 | Advisor with no profile name reads "Legal advisor", never "A team member" or null | list and detail | ✅ |
| 4 | Status filter: Returned shows one row, Cancelled shows one row | `f-1440-filter-cancelled.jpg`; row text read back | ✅ |
| 5 | New request opens the drawer; document picker lists the rich document and the uploaded file; advisor picker lists only the two legal advisors (no founder, team member or mentor) | `f-1440-drawer.jpg` (read_page option list) | ✅ |
| 6 | Send with nothing chosen: "Choose the document to review.", "Choose a legal advisor.", "Enter a subject." and no request sent | `f-1440-drawer-validation.jpg` | ✅ |
| 7 | Choosing a document prefills the subject ("Review of Founders agreement") | screenshot | ✅ |
| 8 | Send request: POST 200, opens the new request, toast "Request sent. Your advisor has been notified." | `f-1440-detail-created.jpg` | ✅ |
| 9 | Detail: back link, subject, "Advisor: Legal advisor", status chip, note, requested date | same | ✅ |
| 10 | Download of a rich document: GET `/document` 200, browser download started (PDF) | network log | ✅ |
| 11 | Post empty comment: "Write a comment first." (checked at 375, same component) | see LA 375 | ✅ |
| 12 | Post comment: appears as "You"; status stays Requested (a founder comment does not move it) | `f-1440-comment-posted.jpg` | ✅ |
| 13 | Cancel request opens a confirm dialog naming the consequences; Escape closes it without cancelling | `f-1440-cancel-dialog.jpg` | ✅ |
| 14 | Returned request: banner "Your legal advisor returned supplier-agreement.pdf with 1 comment." (singular), draft filename shown, "Open it in Documents" goes to `/documents`, no Cancel button | `f-1440-returned-notification-link.jpg` | ✅ |
| 15 | Notification "Your legal advisor returned ... with 1 comment" opens that request | same screenshot (URL `/legal/requests/{id}`) | ✅ |
| 16 | Founder thread shows the advisor's comment as "A team member" (the API's label for a nameless member) | same | ✅ |

## Founder, 375

| # | Control | Evidence | Result |
|---|---|---|---|
| 17 | Returned detail: chip does not stretch, banner, Download full width, no horizontal scroll (scrollWidth 375) | `f-375-returned.jpg` | ✅ |
| 18 | Every control on the page is at least 44px high except the app shell's own top bar | script over `main` | ✅ |

## Team member, 1440 and 375

| # | Control | Evidence | Result |
|---|---|---|---|
| 19 | 1440: sees all three requests with counts, has New request; opens the cancelled one: no Download, no Cancel, thread read-only text | table rows and detail text read back | ✅ |
| 20 | 375: list as stacked cards with advisor line and comment count | `tm-375-list.jpg` | ✅ |
| 21 | 375: drawer is full width, every control 44px+ | `tm-375-drawer.jpg` | ✅ |
| 22 | 375: send a request for a file, lands on its detail | `tm-375-created.jpg` | ✅ |
| 23 | 375: Keep request dismisses the dialog, request stays Requested | script | ✅ |
| 24 | 375: Cancel request, confirm: chip CANCELLED, banner "This request was cancelled on 15 Dec 2026...", Download gone, composer replaced by "can't take new comments", toast | `tm-375-cancel-dialog.jpg` + page text | ✅ |

## Legal advisor (named), 1440

| # | Control | Evidence | Result |
|---|---|---|---|
| 25 | List shows only their request, columns Requested by and Updated, no New request, no comment count | `la-1440-list.jpg` | ✅ |
| 26 | Detail: "Requested by Ada Founder", Download, Upload reviewed draft, thread, no Cancel | `la-1440-detail.jpg` | ✅ |
| 27 | Download of an uploaded file: GET `/document` 200 | network log | ✅ |
| 28 | First comment: POST 200 then the request is refetched and the chip changes to IN REVIEW | `la-1440-in-review-after-comment.jpg`, network log | ✅ |
| 29 | Upload dialog: a `.exe` is refused client-side with the allowlist message and Return draft stays disabled | `la-1440-bad-file.jpg` | ✅ |
| 30 | Upload dialog: a text file named `.pdf` is refused by the API (422) and its own message shown inline | `la-1440-server-422.jpg` | ✅ |
| 31 | Upload dialog: a real `.docx` returns the draft; banner "You returned supplier-agreement.pdf on 15 Dec 2026.", filename, toast, button now "Send another draft" | `la-1440-returned.jpg` | ✅ |
| 32 | A request that names the other advisor: "This request isn't available" with Back to requests (API 404 for the request and its thread, no error dump) | `la-1440-not-your-request.jpg` | ✅ |
| 33 | Login with `?next=/legal/requests/{id}` returns to that request (safe internal path) | URL after login | ✅ |

## Legal advisor, 375

| # | Control | Evidence | Result |
|---|---|---|---|
| 34 | List as a stacked card, no horizontal scroll | `la-375-list.jpg` | ✅ |
| 35 | Detail: stacked layout, Download and Upload reviewed draft 44px+ | `la-375-detail.jpg` | ✅ |
| 36 | Empty comment: "Write a comment first." | `la-375-comment-validation.jpg` | ✅ |
| 37 | Comment posts, thread shows the founder's name and "You", chip IN REVIEW | page text | ✅ |
| 38 | Upload dialog fits the screen, Cancel and Return draft usable | `la-375-draft-dialog.jpg` | ✅ |

## Second legal advisor (LA2)

| # | Control | Evidence | Result |
|---|---|---|---|
| 39 | 1440: list shows only the request naming them (the first advisor's request is not listed) | `la2-1440-list-scoped.jpg` | ✅ |

## Mentor

| # | Control | Evidence | Result |
|---|---|---|---|
| 40 | 1440: `/legal/requests` shows the app's route guard "You don't have access to this page" | `mentor-1440-denied.jpg` | ✅ |
| 41 | 375: same | `mentor-375-denied.jpg` | ✅ |
| 42 | `/legal/requests/{id}` is also guarded, and no advisor-requests call is made | network log | ✅ |

## Founder of another workspace (X)

| # | Control | Evidence | Result |
|---|---|---|---|
| 43 | 1440: empty list "No advisor requests yet" with New request | `other-founder-1440-empty.jpg` | ✅ |
| 44 | 1440: drawer says no legal advisor is in this workspace, nothing to review, and Send request is disabled | drawer text read back | ✅ |
| 45 | 1440: another workspace's request id: API 404 (request and thread) shows "This request isn't available", not an error | `other-founder-1440-not-available.jpg`, network log | ✅ |
| 46 | 375: same not-available state, no horizontal scroll | page text, scrollWidth 375 | ✅ |

## Signed out

| # | Control | Evidence | Result |
|---|---|---|---|
| 47 | 1440: `/legal/requests/{id}` redirects to `/login` with `next` set to that path | URL | ✅ |
| 48 | 375: `/legal/requests` redirects to `/login?...&next=%2Flegal%2Frequests`, no horizontal scroll | URL, scrollWidth 375 | ✅ |

## Cross-cutting

| # | Check | Result |
|---|---|---|
| 49 | The list and thread requests carry the bearer token and workspace header through the existing client (no `cf_token`) | ✅ |
| 50 | Founder and TM shapes and the advisor's narrow shape both render from the same page; the advisor page never reads `advisor` or user ids | ✅ (shape guard `'advisor' in r`) |
| 51 | No em or en dashes in the new rendered copy | grep over the new files | ✅ |
| 52 | Console: the only errors are the browser's own "Failed to load resource" lines for the deliberate 401, 403 and 404 probes (mentor, signed out, foreign request); no JavaScript exceptions | console log (50 entries) | ✅ |
| 53 | Scratch containers `lar-pg` and `lar-redis` removed after the walk | `docker ps` | ✅ |
