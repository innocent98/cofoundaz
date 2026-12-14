# User Management + Reports FE and the founder Report action: finish of Samuel's #277

**What shipped:** the staff Reports tab (moderation scope) finished on `fix/admin-users-fe-finish` (supersedes #277; stacked on
`fix/admin-tickets-fe-finish`), and the founder-side Report action (D11) restored from the reverted #264 and wired to `GET /reports/mine`.

## Why
#277 had no founder entry point for reports (nothing to moderate), offered moderators a Restore the API refuses on escalated items,
did not redirect a revoked moderator, and tested against hand-written mocks. #264 (the founder Report action) was reverted with FE #267.

## How
Keep the Portal shell (earlier PRs), re-wire the Reports tab, and fix 277-3..10 (table at the top of `admin-rewalk.md`).
Decisions: Restore is hidden for a moderator whenever the report ever escalated (`escalated_at`/`escalation_reason`), because the API
answers 403 `SUPER_ADMIN_ONLY` there; "Reported" state comes from `GET /reports/mine` through one hook shared by the three AI chat surfaces.
Rejected: keeping #277's copy of `lib/api/admin-users.ts` (duplicates `admin.ts`).

## What's involved
`components/admin/admin-reports-view.tsx`, `lib/api/admin-reports.ts`, `lib/api/reports.ts` (+ `components/reports/*`, comment and chat
wiring from #264), `hooks/useReportedAiMessages.ts` (used by `app/(dashboard)/ai/page.tsx`, `components/ai-drawer.tsx`,
`components/idea-brief/idea-coach-view.tsx`), `app/admin-portal/page.tsx` (Reports tab), tests + `test/fixtures/admin/admin_reports/*`.

## Verification
tsc, eslint and touched tests locally; every-control walk (35 checks, 1440 + 375) in `admin-rewalk.md`; Opus review in the PR.
Not exercisable live: rate-limited reporting (`RATE_LIMITED`), a second page of reports (the stack has too few).

## Operate / roll back
FE only; revert the merge commit. Merge order: Admin Portal PR, then Tickets, then this one.

## Follow-ups
Revoked staff land on `/onboarding` after the redirect (sign-in routing, lead's area). Show the report reason text on `removed_by_moderation`
comment placeholders per `docs/fe-handoff/admin-reported-issues.md` part 2 if not already done by #264's comment views.
