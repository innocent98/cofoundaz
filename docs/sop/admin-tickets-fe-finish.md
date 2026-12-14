# Support Tickets FE (Admin Support tab + Settings > Help): finish of Samuel's #276

**What shipped:** the staff Support tab and the founder Help tab on the real ticket API, finished on `fix/admin-tickets-fe-finish`
(supersedes #276; stacked on the Admin Portal finish branch, `docs/sop/admin-portal-fe-finish.md`).

## Why
#276 fixed the live crashes (D1-D3) but carried its own copy of the portal shell (old colour tokens, console flash, D12/D13) and left
resolved-ticket controls erroring with `alert()`, a silent 422 on New ticket, and no revoked-staff redirect.

## How
Take the Portal PR's shell and dialog, re-wire the Support tab into it, then fix 276-5..13 (table at the top of `admin-rewalk.md`).
Decision: priority and assign return the full ticket (the API does), so the FE replaces state from the response instead of patching
fields locally. Rejected: keeping #276's shell and patching it (two shells would conflict at merge).

## What's involved
`app/admin-portal/page.tsx` (tab, nav, attention card), `components/admin/admin-support-view.tsx`, `components/settings/help-tab.tsx`,
`lib/api/admin-tickets.ts`, tests + `test/fixtures/admin/admin_tickets/*` (verbatim captures).

## Verification
tsc, eslint and the touched tests locally; every-control walk (59 checks, 1440 + 375) in `admin-rewalk.md`; Opus review in the PR.
Not exercisable live: rate limits, 14-day `TICKET_CLOSED`, `due_soon`/`breached` SLA states (unit-only per the guide).

## Operate / roll back
FE only; revert the merge commit.

## Follow-ups
Capture the 429 `RATE_LIMITED`, 409 `TICKET_CLOSED` and resolve-failure bodies in the API e2e so those three mocks can use captures.
Revoked-then-reinstated staff land on `/onboarding` (API/sign-in routing, lead's area).

## Opus review (Support Tickets)
No blockers. Two mediums fixed in this PR: the canned-replies dialog now also redirects a revoked Admin, and the ticket thread ignores a
slow response for a ticket that is no longer selected (a reply could otherwise have gone to a different founder than the one shown).
Low fixed: the deep-link id is URL-encoded.
