# Super Admin Danger zone FE: every-control walk (2026-12-15)

**Branch:** `feature/super-admin-danger-zone-fe` (PR #296). **Stack:** local API on `develop` f06abb8d (alembic 0113, includes #209) at `localhost:8000`; FE dev server from this worktree on `localhost:3000` proxying to it. **Accounts (local only, `@example.com`):** `dz-sa-1` (A), `dz-sa-2` (B), `dz-admin` (Admin, support, made from A in the Staff tab), `dz-founder` (onboarded), plus a signed-out browser. TOTP through the real MFA setup.
**Method:** a scripted Chromium (Playwright) walk drove the real UI with a separate browser context per account; each result was compared with the live API (overview body, forced API calls, platform status). Screenshots were kept locally, not committed. Widths: 1440x900 and 375x812. Brief row numbers (section D) are in the first column.

**End state:** maintenance OFF (`GET /platform/status` enabled=false) and 0 pending requests, after both widths. The global sign-out drill left all accounts in place.

## Results

| Row | Check | 1440 | 375 | Evidence |
|---|---|---|---|---|
| 1 | Danger zone as A: overview equals API; no key rotation or purge | pass | pass | api: maintenance=false pending=0 lastSignout=null approvers=dz-sa-2@example.com |
| 2 | Only one Super Admin: both request buttons disabled with the explanation | pass | pass | eligible_approvers=0 |
| 2b | Second Super Admin restored and can sign in again | pass | pass | http://localhost:3000/super-admin |
| 3 | A requests maintenance with a message, approver B: toast and pending row | pass | pass | toast=true pendingRows=1 |
| 4 | A cannot approve own request: no Approve button; API refuses if forced | pass | pass | 422 CANNOT_DECIDE_OWN_REQUEST: A different Super Admin has to answer your request. You can cancel it instead. |
| 5 | A requests maintenance again: APPROVAL_ALREADY_PENDING message | pass | pass | dialog error |
| 6 | B rejects: rejected with B reason; nothing changes | pass | pass | toast |
| 6b | Rejected row shows decider and reason; maintenance still off | pass | pass | Turn on maintenance mode \| REJECTED \| Requested by dz-sa-1@example.com \| Approver dz-sa-2@example.com \| Reason Walk 3: planned upgrade window \| M |
| 7 | A requests again; A cancels: cancelled | pass | pass | toast |
| 8 | A requests, B approves: maintenance On with message | pass | pass | B overview shows On + message |
| 10 | Founder banner appears within 60 s without a reload | pass | pass | appeared after 29s |
| 9 | Founder while on: banner with message, readable | pass | pass | Walk message: we are upgrading, back soon |
| 9b | Founder save while on: API message shown, still signed in | pass | pass | http://localhost:3000/settings?tab=profile |
| 12 | Turn off again: 409 message then refetch | pass | pass | dialog error |
| 11b | Founder banner gone within 60 s | pass | pass | 54s |
| 11c | Founder saves work again | pass | pass | no maintenance text after save |
| F3 | All chip lists every request | pass | pass | 7 rows |
| 13 | A requests sign-out, B approves: B lands on /login with the message | pass | pass | http://localhost:3000/login?session=signedout |
| 14a | A lands on sign-in on the next action | pass | pass | http://localhost:3000/login?session=expired&next=%2Fdashboard |
| 14b | Founder lands on sign-in on the next action | pass | pass | http://localhost:3000/login?session=expired&next=%2Fsettings%3Ftab%3Dprofile |
| 14c | Both can sign in again | pass | pass | http://localhost:3000/super-admin \| http://localhost:3000/dashboard |
| 15 | Last global sign-out shows the time | pass | pass | api=2026-12-15T13:49:46.146697+00:00 |
| 18 | Admin opens /super-admin: lands on /dashboard | pass | pass | admin first landing http://localhost:3000/admin-portal then http://localhost:3000/dashboard |
| 18b | Founder opens /super-admin: leaves it, no denied text | pass | pass | http://localhost:3000/dashboard |
| 18c | Signed out opens /super-admin: sign-in page | pass | pass | http://localhost:3000/login?session=expired&next=%2Fdashboard |
| Z | End state: maintenance off, no pending request | pass | pass | status={"enabled":false,"message":null,"since":null} pending=0 |
| 19 | 375: no horizontal overflow on Danger zone | n/a | pass | scrollWidth<=clientWidth |
| 19b | 375: founder banner wraps, no overflow | n/a | pass | overflow check |
| 11 | A turns maintenance off: toast, Off | n/a | pass | toast=true text=Maintenance is off. Danger zone These actions affect every workspace on the platform. Each one needs a second Super Admi |

## Row 17 (audit log), checked at 1440 in the Audit log tab
Entries seen: `approval.requested`, `approval.approved`, `approval.rejected`, `approval.cancelled`, `maintenance.enabled`, `maintenance.disabled`, `platform.global_signout`; each approval reason typed in the walk (for example "Walk 8: approving maintenance", "Walk 13: approving the sign-out drill") appears in the list.

## Notes and honest gaps

- **Rows 16 (expired request) and Load more were not walked live.** Expiry needs 60 minutes or a database edit, and there are fewer than 20 requests. Both are covered by unit tests (settled rows have no actions; filters and `meta.next_cursor`).
- **Row 2** was walked for real: A revoked `dz-sa-2` in the Staff tab (buttons disabled, explanation shown, API `eligible_approvers` empty), then re-added it as Super Admin, and it signed in again (row 2b).
- **After the global sign-out, A's next click on the console went to `/login?session=expired&next=/dashboard`** (rows 14a, 18c): an old staff token gets the guard's plain 404 on `/super-admin/*`, so the console leaves to `/dashboard` as designed for lost access, and the 401 there then ends at sign-in. The end result (sign-in page) matches the brief.
- **Mobile (375):** no horizontal overflow on the Danger zone tab or the founder banner (row 19). The banner sits at the top of the page content and scrolls with it, so on a long form at 375 it can be off screen at the Save button; the blocked save still shows the API message inline next to the button (seen in `founder-blocked-save`). Making the banner sticky is a possible follow-up.
- **Script retries:** the walk script was fixed and re-run several times (a wrong scope click, strict-mode selectors, a stale role-title value, two 375 timing flakes in rows 11 and 18c that passed on a targeted re-run, shown above). No app change was needed for any of them.
- Founder banner timing: appeared 29 s (1440) after approval and cleared 54 s after switch-off, inside the 60 s poll.
- Walk environment quirk: the FE must run on port 3000 locally, because the API only accepts that origin for the refresh cookie (port 3100 gave 403 on `/auth/refresh`).
