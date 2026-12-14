# Super Admin FE: finish of Samuel's #278

**What shipped:** the Super Admin console (Overview, Feature flags, Billing overrides, Staff access, Audit log, Security) on the
real API, finished on `fix/super-admin-fe-finish` (supersedes #278 `feature/super-admin-fe`; Samuel's commits are kept
underneath ours). PR: see the FE repo (title "feat(admin): finish Super Admin FE (supersedes #278)").

## Why
#278 (opened 2026-11-25, never reviewed) was written against invented shapes. Its types and tests were hand-written,
every view used colour classes that are not defined (366 violations of `ui/defined-colour-tokens.test.ts`), and its
copies of the shared dialog and `lib/api/admin.ts` conflicted with the merged Admin finish PRs (#288-#290). Adebayo
decided on 2026-12-14 that we finish outside PRs ourselves.

## How
Twelve findings (278-1..278-12; the last two were found in the walk: the Add Staff draft kept after Cancel, and Comp plan disabled because staff get 422 from `/billing/plans`), listed with their fixes at the top of `docs/checklist/admin-rewalk.md`. Key decisions:
- Develop's `lib/api/admin.ts` and `staff-action-dialog.tsx` win; the Super Admin calls live in `lib/api/admin-super.ts`
  and the dialog gained `children` and `isSubmitDisabled` (amount fields sit inside the step-up dialog).
- Types equal the captured API bodies, and the mocks are those bodies copied verbatim into `test/fixtures/admin/`
  (`admin_billing`, `admin_flags`, `admin_staff`), so a wrong field name fails `tsc`.
- A hidden 404 from any staff call mid-session sends the person to `/dashboard` (access was revoked); only
  `role === 'super_admin'` renders the console.
- Comp plan's paid plan keys come from the typed `PlanKey` because `GET /billing/plans` needs a workspace membership; the API list replaces them if it ever serves staff.
- Billing overrides carry one `request_id` per button press (reused on retry). If an override ends in an unknown
  outcome (network error, 5xx, `REQUEST_ID_REUSED`) the inputs lock, billing reloads and the person is told to check
  Overrides History (Opus finding M1).
- Audit filters are drafts until "Apply filters" (no request per keystroke); dates become local day start/end ISO times.

## What's involved
| Path | Change |
|---|---|
| `app/super-admin/page.tsx` | probe states (hidden 404 → dashboard, 401 blank, other error → retry card), super-admin-only render, `onAccessLost` |
| `components/super-admin/*` | all six views reworked (colour tokens, real field names, validation, stale-response guards) |
| `components/admin/staff-action-dialog.tsx` | optional `confirmCopy`, `children`, `isSubmitDisabled`; panel scrolls |
| `lib/api/admin-super.ts` | types equal the captures; audit CSV export renews the session once on 401 |
| `test/fixtures/admin/admin_{billing,flags,staff}/**` | verbatim captures |
| `app/super-admin/super-admin.test.tsx`, `lib/api/admin-super.test.ts` | 23 + 13 tests from the fixtures |

## Verification
`tsc --noEmit`, eslint and the touched test files green locally (CI runs the rest). Opus review: no High findings; its
Medium (M1 unknown override outcome) and Lows L1-L5, L7 are fixed. Every-control walk on a scratch stack (API `develop`
f06abb8d + this branch) for Super Admin, the three Admin scopes, a revoked staff account, founder, team member and signed
out at 1440 and 375: recorded in `admin-rewalk.md` with evidence in `admin-rewalk-evidence/2026-12-14-sa-finish/`.

## Operate / roll back
Frontend only, no API or env change. Revert the merge commit.

## Follow-ups
- **Danger zone** (maintenance mode, global sign-out, approvals) is a separate brief (`docs/fe-handoff/super-admin-danger-zone.md`) and is not in this PR.
- Opus L6 (accessibility): dialogs have no focus trap or focus return, initial focus lands on the reason field past the amount fields, the export dialog has no initial focus, and the audit scope labels are not tied to their button group.
- The 429 `TOO_MANY_ATTEMPTS` lockout was not exercised live (covered by a unit test only).
