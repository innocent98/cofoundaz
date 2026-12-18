# SOP: Super Admin Danger zone FE and the app-wide maintenance banner (2026-12-15)

**What shipped.** A **Danger zone** tab on `/super-admin` (maintenance mode and global sign-out, each needing a second Super Admin) and a maintenance banner for the founder app. Branch `feature/super-admin-danger-zone-fe`; PR to `develop`. API side: #209. Closes gap rows S22, S23, S24, P6 in `docs/checklist/admin-prd-gaps.md`.

## Why
Adebayo wanted emergency controls (D-ADM-4). The API enforces a second approver and a write block during maintenance; founders need to see why saves fail, and approvers need a UI.

## How
- **Tab** (`components/super-admin/super-admin-danger-view.tsx`): status cards, two request buttons, requests list with filter chips and Load more. Every mutation goes through the existing `StaffActionDialog` (reason + authenticator code), so step-up rules and the `STEP_UP_INVALID` message are shared with the other tabs.
- **Approver rules in the UI:** Approve and Reject only on pending rows you did not request and that are not designated to someone else; Cancel only on your own pending rows. Both request buttons are disabled with "Another active Super Admin is needed to approve this." when `eligible_approvers` is empty. The API still enforces everything.
- **Every 409** refetches overview and list after showing the API message. A hidden 404 leaves the console silently.
- **Approving `global_signout`:** the approver's session is already revoked server side, so the view clears the session (all tabs), removes the workspace id, makes no further API call and goes to the fixed path `/login?session=signedout`; the login page shows "Everyone has been signed out, including you. Sign in again to continue."
- **Maintenance off** is one person, no approver select (`POST /super-admin/maintenance/disable`).
- **Banner** (`components/maintenance-banner.tsx`, mounted in `app/(dashboard)/layout.tsx`): polls the public `GET /platform/status` on load and every 60 s while the tab is visible (and on tab focus). It has no dismiss button. A failed poll keeps the current state.
- **503 handling** (`lib/api/client.ts`): on `503` with `error.code == "MAINTENANCE_MODE"` it raises the banner with the API message, records `Retry-After` (the poller waits at least that long) and rejects with the API error. No sign-out, refresh or retry. Shared state lives in `lib/maintenance.ts`.
- **Rejected alternatives:** a dismissible banner (would hide why a save failed); per-page maintenance handling (brief says no special cases); polling through `apiClient` (would trigger session refresh on a public call).
- **Removed from the mock:** "Rotate all encryption keys", "Purge deleted workspaces" (D-ADM-4).

## What's involved
`lib/api/admin-danger.ts` (client), `lib/maintenance.ts`, `lib/api/client.ts`, `components/maintenance-banner.tsx`, `components/super-admin/super-admin-danger-view.tsx`, `app/super-admin/page.tsx` (nav, last), `app/(dashboard)/layout.tsx`, `app/(auth)/login/page.tsx`. Fixtures: `test/fixtures/admin/admin_danger_zone/` (copied from the API captures). No env or API change.

## Verification
Unit tests with captured fixtures (view, banner, client 503, API module). Live every-control walk: `docs/checklist/super-admin-danger-zone-fe-walk.md`. Opus review: no High; 1 Medium (stale status poll could hide the banner) and 4 Low fixed, 3 Low left (see PR).

**Flaky view test, root cause (2026-12-18):** the request buttons render disabled until the overview fetch resolves. The tests clicked them as soon as they appeared, so on a slow CI runner the click hit a disabled button, the dialog never opened, and the wait for its text timed out (FE #305, #309, #312 raised waits and timeouts but could not fix this). The tests now wait until the button is enabled (`openRequestDialog` in the test file). Proof: with the overview fetch delayed 300 ms, the old file failed 5 of 20 tests and the new one passes 20 of 20.

## Operate / roll back
Revert the PR. If maintenance is left on by mistake, any Super Admin turns it off from the tab, or via `POST /super-admin/maintenance/disable`.

## Follow-ups
Out of scope per brief: scheduled maintenance, editing a sent request, allow-list editor, live push (polling only). The banner is mounted on the founder app only, not on the staff consoles.
