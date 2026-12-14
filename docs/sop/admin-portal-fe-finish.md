# Admin Portal FE: finish of Samuel's #275

**What shipped:** the Admin Portal (Dashboard, Workspaces, Users, step-up staff actions) on the real API, finished on
`fix/admin-portal-fe-finish` (supersedes #275 `feature/admin-portal-fe`; Samuel's commits are kept underneath ours).
PR: see the FE repo (title "fix(admin-portal): finish Admin Portal FE (supersedes #275)").

## Why
Samuel's #275 fixed nearly every defect from the 2026-11-18 re-walk, but the 2026-12-14 review (`docs/checklist/admin-rewalk.md`,
#287) found a blank workspace name on the user profile, hand-written "CAPTURED" mocks that let it pass CI, and a few low
items. Adebayo decided on 2026-12-14 that we finish outside PRs ourselves.

## How
Seven findings (275-1..275-7), listed with their fixes at the top of `admin-rewalk.md`. Key decision: mocks are the
API repo's captured bodies copied verbatim into `test/fixtures/admin/` (the FE CI cannot read `cofoundaz-api/`), and
variants are derived by spreading a capture and overriding existing keys only. The types now match the captures, so a
wrong field name fails `tsc`.

## What's involved
| Path | Change |
|---|---|
| `app/admin-portal/page.tsx` | profile membership `name`; Users chips free/canceled; probe retry screen; no console logging of API errors |
| `components/admin/staff-action-dialog.tsx` | `submittingRef` double-submit guard |
| `lib/api/admin.ts` | types equal the captures |
| `test/fixtures/admin/**` | verbatim captures (14 files) |
| `app/admin-portal/admin-portal.test.tsx`, `lib/api/admin.test.ts`, `components/admin/staff-action-dialog.test.tsx` | use the fixtures; one test per fix |

## Verification
`tsc --noEmit`, eslint and the touched test files green locally (CI runs the rest). Every-control walk on a scratch stack
(API `develop` 646ff06e + this branch) for Super Admin, support/moderation/content Admins, founder, team member, mentor and
signed out at 1440 and 375: all PASS, recorded in `admin-rewalk.md`. Opus review of gating, step-up, token storage and
HTML: no blockers, no mediums; its low (a signed-out visitor saw the retry screen for a moment) is fixed. Not changed: the dialog's 429
lockout resets if the dialog is closed (the server still enforces it) and the KPIs fetch has no scope check (the server is the gate).

## Operate / roll back
Frontend only, no API or env change. Revert the merge commit.

## Follow-ups
Tickets and Reports tabs arrive in `fix/admin-tickets-fe-finish` and `fix/admin-users-fe-finish`; #278 Super Admin is still Samuel's.
