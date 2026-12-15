# FE follow-ups walk, 2026-12-15

Branch `fix/fe-followups-2026-12-15`. Four small items from the lead-30 handoff.

## What was and was not exercised

| Item | Unit tests (real captures as fixtures) | Live at 1440 and 375 |
|---|---|---|
| 1. Dialog focus trap (`hooks/useDialogFocus`, 9 staff dialogs) | `hooks/useDialogFocus.test.tsx` (5), `staff-action-dialog.test.tsx` (+1) | **Not done.** Needs a staff session with a TOTP secret; none was available. Lead to promote a fresh staff account if a live pass is wanted. |
| 2. Analytics D5 (`LinkedExport`) | `linked-export.test.tsx` (3): fetch by id, no fetch when on page, 404 note (capture `get_not_yours_404.json`) | **Not done.** Needs a founder with more than 50 exports. |
| 3. Analytics D6 (`RangePicker` wraps) | `range-picker.test.tsx` (1): `flex-wrap`, no `overflow-x`, three pills present | **Not done.** One-class change; jsdom cannot measure layout. |
| 4. Billing plans workaround removed | `super-admin-billing-view.test.tsx` (2): options come from capture `staff_billing_plans.json` (growth, scale); a failed load disables Comp plan with a reason | **Not done** (staff). |

Honest status: nothing here was clicked in a browser. Checks run locally: `npm run typecheck` clean, `npm run lint` 0 errors
(3 warnings, none in touched files), and the vitest files above (all pass).

## Dialogs covered by the shared hook

StaffActionDialog (every Super Admin and portal action dialog), ReasonActionModal (reports), CannedResponsesDialog,
Support escalate / resolve / reopen, Audit export, Admin portal workspace detail and user profile.
