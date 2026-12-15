# SOP: FE follow-ups batch, 2026-12-15

## What shipped
One FE PR (`fix/fe-followups-2026-12-15`) clearing four lead-30 follow-ups: staff dialog focus handling (Opus L6 on FE #292),
Analytics D5 and D6, and removal of the FE #292 `GET /billing/plans` workaround.

## Why
- L6: staff dialogs did not trap Tab, did not return focus to the opener, and some had no initial focus.
- D5: `/exports?highlight=<id>` read page 1 only, so a notification link to an export older than the newest 50 found no row.
- D6: at 375 the period pills scrolled inside their own row, hiding "This month", "Last month" and "Custom".
- Billing: staff got 422 from `GET /billing/plans`, so the Super Admin Comp plan list was hard-coded. API #272 now returns 200.

## How
| Item | Change |
|---|---|
| L6 | New `hooks/useDialogFocus.ts`: initial focus (kept if the dialog already focused a field), Tab / Shift+Tab wrap, Escape via an optional callback (omitted while a request is in flight), focus returns to the opener on close, and a stack so only the top dialog reacts when one opens over another (a step-up dialog over the user profile). Wired into all 9 staff dialogs. Esc on window was replaced by a capture listener on `document`. |
| D5 | `analytics-reports/_components/linked-export.tsx`: when `highlight` is not among the loaded rows it calls `getExport(id)` (the API has `GET /exports/{id}`, so no API change) and pins the row above the history with the normal row actions; a 404 shows a plain note. |
| D6 | `RangePicker` group is `flex-wrap` instead of `overflow-x-auto`. |
| Billing | `super-admin-billing-view.tsx`: `PAID_PLANS` fallback removed; plans load from the API; until then Comp plan is disabled, and a failed load keeps it disabled with a reason in the tooltip. |

Rejected: Radix/shadcn dialog (none in the repo; the staff dialogs are hand-built, and swapping 9 would be a larger change); paging the list until the row appears for D5 (unbounded requests).

## What's involved
`hooks/useDialogFocus.ts` (+test), `components/admin/{staff-action-dialog,admin-reports-view,admin-support-view,canned-responses-dialog}.tsx`,
`components/super-admin/{super-admin-audit-view,super-admin-billing-view}.tsx`, `app/admin-portal/page.tsx`,
`app/(dashboard)/analytics-reports/{exports/page.tsx,_components/linked-export.tsx,_components/metric.tsx}`,
fixtures `test/fixtures/admin/admin_staff/staff_billing_plans.json`, `test/fixtures/analytics_exports/*` (verbatim API captures).

## Verification
Unit tests listed in `docs/checklist/fe-followups-2026-12-15-walk.md`; typecheck and lint clean. Live walk at 1440 and 375 against the local API (54 exports for D5, a real staff session for the dialogs); see the walk doc. The walk found initial focus on the wrong control, now fixed in the hook (first form field preferred). A security review also led to a UUID check on the highlight id and `encodeURIComponent` in `getExport`.

## Operate / roll back
FE only, no config. Revert the PR.

## Follow-ups
- Support escalate/resolve/reopen, canned responses and the portal workspace modal were not walked live (same hook).
- Team page still has its own local `useFocusTrap`; it could move to the shared hook.
- Dialogs close on backdrop click in the portal modals but not elsewhere (unchanged).
