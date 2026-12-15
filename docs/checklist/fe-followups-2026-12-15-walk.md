# FE follow-ups walk, 2026-12-15

Branch `fix/fe-followups-2026-12-15`. Four small items from the lead-30 handoff.

## Live walk, 2026-12-15 (local API on develop, FE dev server from this branch, in-app browser)

Accounts (throwaway, local only): a founder `ff-founder@example.com` (Growth-capable, 54 data-table exports made through the real
`POST /analytics/exports/data-tables`) and a Super Admin `ff-sa@example.com` (verified in the DB row, TOTP set through the real MFA
endpoints, promoted by the lead). All values are measured with JS on the live page or read from the real keyboard events.

| # | Check | 1440 | 375 |
|---|---|---|---|
| D5 | Highlight link to the **oldest** of 54 exports (page 1 holds 50, oldest not among them: `hasOldestRow:false`) | PASS: pinned card "This export is older than the history shown below", Data tables, READY, Download | PASS: same card present |
| D5 | Highlight link to a valid UUID that does not exist | PASS: "We couldn't open the export from your link. Export not found. ..." (API 404 `NOT_FOUND`), no pinned row | not repeated (same component) |
| D6 | Period pills wrap, no horizontal scroll | n/a (fits on one row) | PASS: group `scrollWidth 301 <= clientWidth 301`, page `375 <= 375`; rows at y 1543 / 1595 / 1647, so 7 days, 30 days, 90 days, 12 months, This month, Last month and Custom are all on screen |
| Billing | Comp plan reads `/billing/plans` as staff | PASS: two `GET /billing/plans` 200 from `localhost:8000`; select options `growth`, `scale` | PASS: same options |
| L6 Comp plan (Super Admin) | Opened with the keyboard: initial focus on the Plan select; Shift+Tab twice goes Close dialog then wraps to Cancel; Tab from Cancel wraps to Close dialog; Esc closes; focus returns to the Comp plan button | PASS | PASS (Shift+Tab x2 to Cancel, Esc, focus back on Comp plan) |
| L6 Audit export (Super Admin) | Esc closes and focus returns to Export CSV; reopened, initial focus on the reason field | PASS | not repeated |
| L6 stacked | Admin portal Users > View > profile; Suspend user opens the step-up dialog over it. First Esc closes only the top dialog (focus back on Suspend user); second Esc closes the profile and focus returns to the View button | PASS | PASS (plus Shift+Tab x2 inside the top dialog lands on Cancel, Tab wraps to Close dialog; page has no horizontal scroll) |

Found and fixed during the walk: initial focus in the Audit export dialog landed on the Close button, and in step-up dialogs on the
reason field, below the amount, plan and days fields (the exact L6 complaint). `useDialogFocus` now prefers the first form field;
the dialog-specific autofocus was removed. Re-walked after the fix.

Not walked live: the support escalate / resolve / reopen dialogs, canned responses, reports reason, and the admin portal workspace
modal. They use the same hook; unit tests cover the hook.

Honest limits: nothing was written (no Suspend, no Comp was submitted). Screenshots were taken in the pane but are not stored in
the repo; the numbers above are the measurements.

## Unit tests (real captures as fixtures)

| Item | Tests |
|---|---|
| 1. Dialog focus (`hooks/useDialogFocus`) | `useDialogFocus.test.tsx` (6), `staff-action-dialog.test.tsx` (+2) |
| 2. D5 (`LinkedExport`) | `linked-export.test.tsx` (4): fetch by id, none when on page, non-UUID id never sent, 404 note (capture `get_not_yours_404.json`) |
| 3. D6 (`RangePicker`) | `range-picker.test.tsx` (1) |
| 4. Billing plans | `super-admin-billing-view.test.tsx` (2), capture `staff_billing_plans.json` |

Checks run locally: `npm run typecheck` clean, `npm run lint` 0 errors (3 warnings, none in touched files), touched vitest files pass.

## Dialogs covered by the shared hook

StaffActionDialog (every Super Admin and portal action dialog), ReasonActionModal (reports), CannedResponsesDialog,
Support escalate / resolve / reopen, Audit export, Admin portal workspace detail and user profile.
