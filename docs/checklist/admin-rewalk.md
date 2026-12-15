# Admin Portal + Super Admin: every-control re-walk of the merged FE

## 2026-12-14 finish pass: Super Admin (supersedes #278)

Built on the merged Admin finishes (#288-#290). Samuel's #278 (`feature/super-admin-fe`, +4897/-1097, opened 2026-11-25, never reviewed) was
finished on `fix/super-admin-fe-finish`; his commits are kept. Develop's `lib/api/admin.ts` and `staff-action-dialog.tsx` win; only the Super Admin wiring was re-applied.

| Finding | Fix |
|---|---|
| 278-1 every view used undefined colour classes (366 violations; the guard test `ui/defined-colour-tokens.test.ts` failed) | all mapped to defined tokens; guard passes; toasts raised above modals |
| 278-2 his copies of `staff-action-dialog.tsx` and `lib/api/admin.ts` were stale and conflicted with #288 | merged develop, kept develop's, extended the dialog (`children`, `isSubmitDisabled`, optional copy, scrolling panel) |
| 278-3 types and tests were hand-written: `actor_id`, `owner`, `full_name` on `/admin/me`, `pending_refund_minor`, kind `extend_trial`, `invoice_number` at the override top level, a flag impact without key/total | types equal the captures; mocks are the captures copied verbatim into `test/fixtures/admin/{admin_billing,admin_flags,admin_staff}` |
| 278-4 Audit: wrong action names, an email accepted as actor (API 422), bare dates (end day excluded), a request per keystroke, stale Reset, stale-cursor retry duplicated rows | real action options with prefix groups, UUID check, local-day ISO dates, Apply button, request-sequence guard, stale cursor refetches from the top |
| 278-5 Billing: Pending always ₦0, empty trial details, "invoice" instead of its number, actions used the search pick not the loaded workspace, invalid amounts not gated, invented plan keys | `refund_pending_minor`, `details`, number from `details.invoice_number`, actions use `billing.workspace.id` with a load guard, kobo-exact and range validation |
| 278-6 no hidden-404 handling mid-session | every load and mutation sends a hidden 404 to `/dashboard` (`onAccessLost`) |
| 278-7 any probe error bounced to `/dashboard` | only a hidden 404 redirects; other errors show a retry card; 401 stays blank |
| 278-8 Flags: allow-list showed ids, new key silently rewritten, no-op saves spent a code, description required | names via workspace lookup, key shows validation, no-op disabled, description optional |
| 278-9 toasts under modals | `z-[70]` |
| 278-10 Danger zone (maintenance, global sign-out, approvals) not present | **not in this PR**: separate brief `docs/fe-handoff/super-admin-danger-zone.md` |
| 278-11 (found in the walk) cancelling Add Staff kept the draft, so reopening could start with no scope and a disabled submit | form resets on open (+ test) |
| 278-12 (found in the walk) Comp plan could never be enabled: `GET /billing/plans` needs a workspace membership, staff get 422 | paid plan keys from the typed `PlanKey` (growth, scale). **Workaround removed 2026-12-15:** API #272 serves staff the catalogue, the view reads `GET /billing/plans` |
| Opus review | no High. M1 (unknown override outcome after a network error, 5xx or `REQUEST_ID_REUSED`: inputs lock, billing reloads, "check Overrides History") and L1-L5, L7 fixed. **L6 FIXED 2026-12-15 (`fix/fe-followups-2026-12-15`, `hooks/useDialogFocus`); was: dialogs have no focus trap or focus return, initial focus lands past the amount fields, export dialog has no initial focus, scope labels are not tied to their button group |

### Every-control walk: `fix/super-admin-fe-finish`

Scratch stack: API `develop` f06abb8d + this branch, throwaway accounts (two Super Admins, support/moderation/content Admins, a revoked Admin, founder, team member, and
PaidCo / TrialCo / WalkCo workspaces). Driven with Playwright through the real login and authenticator screens. Stateful steps ran at 1440; at 375 every tab was opened and checked for
page overflow. Evidence: `admin-rewalk-evidence/2026-12-14-sa-finish/`. The walk script ran in several parts; rows that failed on a script error (not the app) were re-run and the final result is shown.

| # | Role | Control | Width | Result | Note |
|---|---|---|---|---|---|
| NS-1 | signed out | open `/super-admin` | 1440, 375 | PASS | lands on `/login`; no console text; only `/admin/me` called |
| NS-2 | founder, team member | open `/super-admin` | 1440, 375 | PASS | lands on `/onboarding` (scratch accounts are not onboarded); no staff calls; no flash |
| NS-3 | support, moderation, content Admin | open `/super-admin` | 1440, 375 | PASS | lands on `/dashboard`; only `/admin/me` called |
| NS-4 | revoked Admin | open `/super-admin` | 1440, 375 | PASS | lands away; no staff calls |
| SA-01 | Super Admin | banner, 6 tabs, overview total | 1440 | PASS | 5 workspaces |
| SA-02 | Super Admin | own row and revoked row show no actions | 1440 | PASS | |
| SA-03 | Super Admin | add unknown email | 1440 | PASS | API message "No account with that email..."; dialog open, still signed in |
| SA-04 | Super Admin | add account without an authenticator | 1440 | PASS | `STAFF_MFA_REQUIRED` message |
| SA-05 | Super Admin | Admin with no scope | 1440 | PASS | submit disabled |
| SA-06 | Super Admin | reinstate a revoked account (invite again) | 1440 | PASS | row active; API 201 |
| SA-07 | Super Admin | edit scopes, then revoke | 1440 | PASS | PATCH 200, revoke 200, row "Revoked" |
| SA-08 | Super Admin | wrong code | 1440 | PASS | `STEP_UP_INVALID` 403, wait message, dialog stays, not signed out |
| SA-09 to SA-15 | Super Admin | flags: list, bad key blocked, create, rollout 10% with impact, off then on keeps 10%, edit disabled until a change, allow-list shows names | 1440 | PASS | no raw ids shown |
| SA-16 | Super Admin | Starter workspace shows "Starter, free"; grant 500 credits | 1440 | PASS | |
| SA-17 | Super Admin | comp Growth 30 days on a free workspace | 1440 | PASS | after fix 278-12 (it failed before: Comp disabled) |
| SA-18 | Super Admin | comp on a paying workspace | 1440 | PASS | button disabled |
| SA-19 | Super Admin | partial refund ₦5,000 | 1440 | PASS | Pending ₦5,000, Refundable ₦19,000 |
| SA-20 | Super Admin | refund above refundable | 1440 | PASS | submit disabled |
| SA-21 | Super Admin | mark refund done | 1440 | PASS | |
| SA-22 | Super Admin | extend trial: 90 blocked, 7 saves | 1440 | PASS | |
| SA-23 | Super Admin | extend trial on a non-trialing workspace | 1440 | PASS | disabled |
| SA-24 | Super Admin | audit prefix filter "billing." | 1440 | PASS | 4 rows, all `billing.*` (see `sa-audit-prefix.png`) |
| SA-25 | Super Admin | actor filter given an email | 1440 | PASS | Apply disabled, hint asks for a uuid |
| SA-26 | Super Admin | export CSV | 1440 | PASS | submit disabled without a reason; `audit-log.csv` downloaded |
| SA-27 | Super Admin | `audit.exported` row | 1440 | PASS | |
| SA-28 | Super Admin | Security tab | 1440 | PASS | read-only, no controls |
| SA-M | Super Admin | all six tabs | 375 | PASS | no horizontal overflow |

**Not walked live:** the Danger zone (not built); the 429 `TOO_MANY_ATTEMPTS` lockout (unit test only); Audit "Load more" (fewer than 25 rows exist); a real Paystack refund payout and the comp lapse timer; a mentor account (same non-staff hidden-404 path as the founder); stateful steps at 375.

---

## 2026-12-14 finish pass: Users, Reports and the founder Report action (supersedes #277)

Built on the merged Tickets finish (#289). #277's own copies of the shell and dialog were dropped; the Reports tab was re-wired into the Portal
shell (moderation scope only). #277's duplicate `lib/api/admin-users.ts` was dropped (the Portal PR's `lib/api/admin.ts` already has the
users and workspaces calls). The founder Report action that #264 shipped and FE #267 reverted was restored (D11) and finished.

| Finding | Fix |
|---|---|
| 277-1 / D11 founders had no way to report | `ReportDialog` + Report on AI replies and comments restored from #264; AI replies on `/ai`, the drawer and the idea coach read `GET /reports/mine` (`useReportedAiMessages`) so "Reported" survives a reload |
| 277-2 workspace name blank in the profile | fixed in the Portal PR (`name`, not `workspace_name`) |
| 277-3 moderators offered Restore on an escalated-then-removed report (API 403 `SUPER_ADMIN_ONLY`) | Restore only when the report never escalated, or for a Super Admin |
| 277-4 revoked moderator stayed on the console | `AdminReportsView` takes `onPotentialRevoke`; every catch calls it |
| 277-6 counts went stale | counts refetch on every tab switch |
| 277-7 unbounded search | `maxLength` 120 |
| 277-8 no feedback after a decision | success notices (`role=status`) for Dismiss/Escalate/Remove/Restore |
| 277-9 409 read as one thing; stale detail | branch on `ALREADY_ESCALATED` / `REPORT_CLOSED`; request-id guards on list and detail |
| 277-10 types and classes | types match the captures (`note`, `author`, `escalated_at`, staff `email`); `py-0.2` (not a class) replaced |
| 277-11 hand-written mocks | tests use `test/fixtures/admin/admin_reports/*` (verbatim captures) |
| bug found while testing | `myReports()` returned `[]` for the real `GET /reports/mine` body (`{data:{reports:[...]}}`); it now unwraps it |

### Every-control walk: `fix/admin-users-fe-finish`

Scratch stack: API at develop (0114) + this branch, throwaway accounts. Walked as moderation admin, content/support admins, Super Admin, founder, team member, mentor, signed out, at 1440 and 375. Stateful steps ran at 1440; 375 is read-only plus layout.

| # | Role | Control | Widths | Result | Note |
|---|---|---|---|---|---|
| D11-a | Founder | AI reply shows a Report control | 1440 | PASS |  |
| D11-b | Founder | "Something else" with no note keeps Submit disabled | 1440 | PASS |  |
| D11-c | Founder | submitting marks the reply "Reported" | 1440 | PASS |  |
| D11-d | Founder | "Reported" survives a reload (GET /reports/mine) | 1440 + 375 | PASS |  |
| D11-e | Founder | no console errors on the AI page | 1440 | PASS |  |
| R1 | Admin(moderation) | Reports tab exists and lists open reports with counts | 1440 | PASS |  |
| R2 | Admin(moderation) | detail shows the snippet as plain text (HTML not rendered) | 1440 | PASS |  |
| R3 | Admin(moderation) | author shown by name only, no author email anywhere | 1440 | PASS |  |
| R3b | Admin(moderation) | reporter email shown (brief: staff see the reporter) | 1440 | PASS |  |
| R4 | Admin(moderation) | search box has maxLength 120 | 1440 | PASS |  |
| R5 | Admin(moderation) | search narrows the list | 1440 | PASS |  |
| R5b | Admin(moderation) | search "cheap followers" leaves 1 row | 1440 | PASS |  |
| R6 | Admin(moderation) | reason filter Spam leaves 1 row | 1440 | PASS |  |
| R7 | Admin(moderation) | Dismiss: 9-character reason keeps Confirm disabled | 1440 | PASS |  |
| R8 | Admin(moderation) | Dismiss → success notice, counts update (Open 2, Closed 1) | 1440 | PASS |  |
| R9 | Admin(moderation) | Escalate → notice, Escalated 1 | 1440 | PASS |  |
| R10 | Admin(moderation) | escalated report: "Waiting for a Super Admin", no Dismiss/Remove/Restore | 1440 | PASS |  |
| R11 | Admin(moderation) | Remove with a wrong code → STEP_UP_INVALID message, dialog stays | 1440 | PASS |  |
| R12 | Admin(moderation) | Remove with a fresh code → notice "Content removed." | 1440 | PASS |  |
| R13 | Admin(moderation) | Closed tab: removed, never-escalated report offers Restore to a moderator | 1440 | PASS |  |
| R14 | Admin(moderation) | Restore with TOTP → notice "Content restored." | 1440 | PASS |  |
| R15 | Super Admin | escalated report shows Remove/Dismiss to a Super Admin | 1440 | PASS |  |
| R16 | Super Admin | SA removes the escalated item with TOTP | 1440 | PASS |  |
| R17 | Super Admin | SA is offered Restore on the removed escalated report | 1440 | PASS |  |
| R18 | Admin(moderation) | moderator is NOT offered Restore on a removed report that went through escalation (277-3) | 1440 | PASS |  |
| R19 | Admin(content) | no Reports tab for an admin without moderation scope | 1440 | PASS |  |
| R19 | Admin(support) | no Reports tab for an admin without moderation scope | 1440 | PASS |  |
| R20 | founder | /admin-portal → /dashboard, no console text flashed, only /admin/me called | 1440 | PASS |  |
| R20 | tm | /admin-portal → /dashboard, no console text flashed, only /admin/me called | 1440 | PASS |  |
| R20 | mentor | /admin-portal → /dashboard, no console text flashed, only /admin/me called | 1440 | PASS |  |
| R21 | Signed out | /admin-portal → /login | 1440 | PASS |  |
| R22 | Admin(moderation) | Reports list renders, no horizontal overflow | 375 | PASS |  |
| 277-4 | Admin(moderation, revoked) | revoked mid-session on Reports → next call leaves the console, nothing left on screen | 1440 | PASS |  |
| R23 | Admin(moderation) | detail pane reachable at 375 with Dismiss/Escalate/Remove | 375 | PASS |  |

**35 of 35 checks PASS** (34 controls).



## 2026-12-14 finish pass: Support Tickets (supersedes #276)

Built on the merged Admin Portal finish (#288): #276's own copies of `app/admin-portal/page.tsx` and `components/admin/staff-action-dialog.tsx`
were dropped in favour of the Portal PR's (that copy brought back 43 bare `brand` classes, the 'Verifying console access...' then 404 flash,
D12, D13). The Support tab, the "Needs attention" card and the nav item were re-wired into the Portal shell with defined colour tokens.

| Finding | Fix |
|---|---|
| 276-1..4 shell regressions (D5, SO3, 404 handling, D12/D13) | dropped #276's shell; Portal PR's shell used |
| 276-5 revoked Admin stayed on the console | `AdminSupportView` takes `onPotentialRevoke`; every catch calls it, the page redirects |
| 276-6 server 422 on New ticket showed nothing | `field_errors` is an array `[{field, message}]`: mapped per field, top-level message as fallback |
| 276-7 resolved ticket: Priority/Assign/reply | selects disabled, "Assign to me" hidden, reply replaced by "Reopen it to reply", inline errors instead of `alert()` |
| 276-8 null author crash | author typed nullable; "Deleted user" / "Deleted staff" |
| 276-9 no reply/note length cap | `maxLength` 5000 + counter |
| 276-10 stale SLA after priority change | priority and assign return the whole ticket; the thread and row use it |
| 276-11 stale list on fast filter changes | request id guard |
| 276-12 every 409 read "already escalated" | branch on `ALREADY_ESCALATED` |
| 276-13 hand-written mocks | tests use `test/fixtures/admin/admin_tickets/*` captures |

### 2026-12-14 finish pass: `fix/admin-tickets-fe-finish` (supersedes #276)

Same scratch stack as the Portal pass (API `develop` `646ff06e`, scripted Chromium at 1440 and 375), FE = this branch. Seeded: five support tickets (one body `<script>alert(1)</script>`, one from a team member), a second workspace's ticket, support/moderation/content/second-support Admins. The shell, dialog and `isHidden404` are the Portal PR's (this PR drops #276's copies); signed-out and mentor gating are covered there. Evidence `admin-rewalk-evidence/2026-12-14-finish/b2-*.png`.

| # | Role | Control | Widths | Result | Note |
|---|---|---|---|---|---|
| AP6 | Admin(support) | Support tab opens; Open/Mine/Resolved counts equal API | 1440 + 375 | PASS |  |
| AP6b | Admin(support) | queue lists the 5 seeded tickets with workspace and age | 1440 + 375 | PASS |  |
| AP29 | Admin(support) | header and page do not overflow at this width | 1440 + 375 | PASS |  |
| SO5 | Admin(support) | <script> ticket body shows as text, no script element in the thread | 1440 + 375 | PASS |  |
| AP7-cap | Admin(support) | reply box has maxLength 5000 + counter | 1440 + 375 | PASS |  |
| AP7-reply | Admin(support) | reply appears in thread, box cleared, ticket auto-assigned | 1440 + 375 | PASS |  |
| AP7-note | Admin(support) | internal note saved and listed as staff note | 1440 + 375 | PASS |  |
| AP7-prio | Admin(support) | priority P1 saved and shown on the row | 1440 + 375 | PASS |  |
| AP7-assign | Admin(support) | Assign to me assigns; "Mine" count goes up | 1440 + 375 | PASS |  |
| AP7-esc-min | Admin(support) | escalate reason under 10 chars cannot be submitted | 1440 + 375 | PASS |  |
| AP7-esc | Admin(support) | escalate works: ESCALATED + reason banner, priority P1, no code asked | 1440 + 375 | PASS |  |
| AP7-resolve | Admin(support) | resolve with no authenticator code; ticket leaves Open | 1440 + 375 | PASS |  |
| 276-7 | Admin(support) | resolved ticket: Priority + Assignee disabled, no Assign to me, reply replaced by Reopen hint, no alert() | 1440 + 375 | PASS |  |
| AP7-reopen | Admin(support) | reopen (reason optional) puts it back in Open | 1440 + 375 | PASS |  |
| AP7-filters | Admin(support) | priority, escalated, unassigned filters and search by number hit the API | 1440 + 375 | PASS |  |
| AP7-canned | Admin(support) | Manage replies dialog opens | 1440 + 375 | PASS |  |
| S-clean | Admin(support) | no page errors; no alert() dialogs raised | 1440 + 375 | PASS |  |
| AP-mod | Admin(moderation) | no Support tab, no View Support, no ticket calls | 1440 + 375 | PASS |  |
| S-sa | Super Admin | Support tab opens with queue | 1440 + 375 | PASS |  |
| F-list | Founder | Settings > Help lists the workspace tickets incl. the team member one | 1440 + 375 | PASS |  |
| F-thread | Founder | ticket thread opens (D2), staff messages oldest first, no staff notes | 1440 + 375 | PASS |  |
| F-clean | Founder | no page errors on Help | 1440 + 375 | PASS |  |
| F-deeplink | Founder | /settings/help/{id} opens the thread (D2) | 1440 + 375 | PASS |  |
| F-staffmsg | Founder | thread shows "Cofoundaz Support" for staff replies and no internal notes | 1440 + 375 | PASS |  |
| F-reply | Founder | founder reply posts into the thread | 1440 + 375 | PASS |  |
| F-other-ws | Founder | another workspace's ticket → 'Ticket not found', no data leaked | 1440 + 375 | PASS |  |
| 276-6 | Founder | server 422 shows the field message (not silent) | 1440 + 375 | PASS |  |
| F14 | Founder | valid New ticket → created and its thread opens | 1440 + 375 | PASS |  |
| SO3 | founder | /admin-portal → /dashboard with no console text at any frame, only /admin/me | 1440 | PASS |  |
| SO3 | tm | /admin-portal → /dashboard with no console text at any frame, only /admin/me | 1440 | PASS |  |
| 276-5 | Admin(support, revoked) | revoked mid-session on the Support tab → next call lands on /dashboard, no console left on screen | 1440 | PASS |  |

**59 of 59 checks PASS** (31 controls).


## 2026-12-14 finish pass (we finished Samuel's PRs ourselves)

Samuel is no longer doing the fixes (Adebayo, 2026-12-14); the three PRs are finished on new branches cut from his heads,
one PR each, in merge order. Findings 275-1 to 275-7 are fixed on `fix/admin-portal-fe-finish`:

| Finding | Fix | Where |
|---|---|---|
| 275-1 profile workspace name blank | read `name` (the profile sends `name`, only the list's `primary_workspace` says `workspace_name`) | `page.tsx` workspaces section, `lib/api/admin.ts` |
| 275-2 hand-written mocks | tests import the captured bodies verbatim from `test/fixtures/admin/` (copied from `cofoundaz-api/e2e/_captures/admin_users`, `admin_staff`); variants only spread a capture and override existing keys | `test/fixtures/admin/**`, `admin-portal.test.tsx`, `admin.test.ts` |
| 275-3 Users billing chips | added `free`, `canceled` | `page.tsx` |
| 275-4 `console.error` of API errors | removed (`openUserProfile` already handles its own errors) | `page.tsx` |
| 275-5 wrong types | matched to the captures (`interval`, no `connected_at`, no `full_name` on `/admin/me`, no `owner_name`/`last_active_at` on workspace detail, session `expires_at`, membership fields) | `lib/api/admin.ts` |
| 275-6 double submit | `submittingRef` guard in the step-up dialog | `staff-action-dialog.tsx` |
| 275-7 any `/admin/me` failure bounced staff | only the hidden 404 redirects; other errors show "We couldn't load this page." with Try again | `page.tsx` |

### 2026-12-14 finish pass: `fix/admin-portal-fe-finish` (supersedes #275)

**Stack:** API `origin/develop` `646ff06e` (head migration 0114) on a scratch Postgres 17 (:55611) + Redis (:56611), uvicorn :8041 + worker, stub LLM, file mail, every key generated for the run (no `.env` read). FE: this branch on `next dev` :3041 proxied to :8041. Accounts are throwaway `delivered+adminfe-…@resend.dev` placeholders seeded through the real API (Super Admin by `create_super_admin`, support/moderation/content/second-support Admins by `POST /super-admin/staff`, two founders, a team member, a mentor, an unverified user). Authenticator codes were computed from the enrolled secrets, never reused. Driven with a scripted Chromium (one script, not the Playwright suite) at 1440 x 900 and 375 x 812; each check reads the page text or the network log and compares with the API. Moderation and Support-ticket tabs do not exist in this branch (they ship in the next two PRs). Evidence: `admin-rewalk-evidence/2026-12-14-finish/b1-*.png`.

| # | Role | Control | Widths | Result | Note |
|---|---|---|---|---|---|
| G-sup-1 | Admin(support) | console opens with Dashboard, Workspaces, Users only | 1440 + 375 | PASS |  |
| G-sup-2 | Admin(support) | role + scope chips visible | 1440 + 375 | PASS |  |
| AP1 | Admin(support) | dashboard tiles show workspaces=2, activation 100%, MRR ₦0 | 1440 + 375 | PASS |  |
| AP29 | Admin(support) | header does not overflow or wrap over the pill | 1440 + 375 | PASS |  |
| AP4 | Admin(support) | Refresh refetches KPIs | 1440 + 375 | PASS |  |
| AP8 | Admin(support) | workspaces list: owner, plan, seats match API | 1440 + 375 | PASS |  |
| AP30w | Admin(support) | no page overflow | 1440 + 375 | PASS |  |
| AP28 | Admin(support) | stage + billing filters sent to API; trialing = empty | 1440 + 375 | PASS |  |
| AP28b | Admin(support) | billing=free filter returns both workspaces | 1440 + 375 | PASS |  |
| AP9 | Admin(support) | workspace detail: owner email, seats 2 / 1, plan Starter/Free, members with names, usage meters | 1440 + 375 | PASS |  |
| AP10 | Admin(support) | member View user opens the user profile | 1440 + 375 | PASS |  |
| AP26 | Admin(support) | Escape closes the profile | 1440 + 375 | PASS |  |
| AP19 | Admin(support) | users list: workspace + plan + billing columns filled; status label readable | 1440 + 375 | PASS |  |
| AP21 | Admin(support) | search by workspace name → founder, TM, mentor | 1440 + 375 | PASS |  |
| AP22 | Admin(support) | billing chips Free and Canceled send billing_status | 1440 + 375 | PASS |  |
| AP11 | Admin(support) | profile: workspace name Rewalk Co, role, plan, IP 127.0.0.1, status | 1440 + 375 | PASS |  |
| AP12 | Admin(support) | reason under 10 chars disables submit with counter | 1440 + 375 | PASS |  |
| AP31 | Admin(support) | step-up dialog fits the viewport | 1440 + 375 | PASS |  |
| AP13 | Admin(support) | wrong code → message, code cleared, still signed in | 1440 + 375 | PASS |  |
| AP14 | Admin(support) | suspend → toast visible, status Suspended, buttons follow can | 1440 + 375 | PASS |  |
| AP17 | Admin(support) | toast is above the modal overlay | 1440 + 375 | PASS |  |
| AP14b | Admin(support) | suspended founder cannot sign in | 1440 + 375 | PASS |  |
| AP16 | Admin(support) | unsuspend → Active again | 1440 + 375 | PASS |  |
| AP18 | Admin(support) | password reset sent, button cooldown | 1440 + 375 | PASS |  |
| AP24 | Admin(support) | resend verification sent, cooldown | 1440 + 375 | PASS |  |
| AP25 | Admin(support) | Admin on a Super Admin profile: sessions hidden, every action disabled | 1440 + 375 | PASS |  |
| S-noconsole | Admin(support) | no console.error entries from API errors | 1440 + 375 | PASS |  |
| R1 | Admin(content) | only Dashboard offered; no workspaces/users calls | 1440 + 375 | PASS |  |
| S38 | Super Admin | Dashboard, Workspaces, Users + Super admin badge | 1440 + 375 | PASS |  |
| G-founder2 | founder2 | /admin-portal → /dashboard, no console text at any frame, only /admin/me | 1440 + 375 | PASS |  |
| G-tm | tm | /admin-portal → /dashboard, no console text at any frame, only /admin/me | 1440 + 375 | PASS |  |
| G-mentor | mentor | /admin-portal → /dashboard, no console text at any frame, only /admin/me | 1440 + 375 | PASS |  |
| G1 | signed out | /admin-portal → /login, no console text, no staff call but /admin/me | 1440 + 375 | PASS |  |
| S42 | Admin(support2) | revoked mid-session → next call lands on /dashboard | 1440 | PASS |  |

**67 of 67 checks PASS** (34 controls).


## 2026-12-14: review of Samuel's re-opened PRs (#275, #276, #277)

**Reviewed:** FE #275 `feature/admin-portal-fe` @ `0f566558`, #276 `feature/admin-tickets-fe` @ `9214155a`, #277
`feature/admin-users-fe` @ `8d3d0d01`, each on its own against API `develop` `646ff06e` (head migration 0114). #278
Super Admin was skipped because it has had no push since 2026-11-25, so D4, D6, D7, D10, D16-D18 and SO2 are still open
there. All three PRs are CI-green. **No PR was merged, pushed to, or commented on.**

| PR | Verdict | Why, in one line |
|---|---|---|
| **#275** Admin Portal + StaffActionDialog | **Changes needed (small)** | Every D/SO item for the module is fixed and walked green. One medium live bug: the user profile's workspace name is blank. The mocks are still hand-written. |
| **#276** Support Tickets + Settings › Help | **Changes needed** | D1, D2, D3 and D19 are fixed live and the ticket flows work. But its own copy of `app/admin-portal/page.tsx` is the old shell: D5 (38 bare `brand` classes), D12, D13 and SO3 are all back. Plus a silent 422 on Help and resolved-ticket controls that answer with `alert()`. |
| **#277** User Management + Reports | **Changes needed** | Reports are fixed (D14, D15, SO1) and walked green. But D9 is only partly fixed (same blank workspace name), and D11 is not fixed: the founder Report action is in none of the PRs. Moderators are offered Restore on escalated items and get a 403 after spending a code. It also duplicates all of #275. |

**Cross-PR (do this first):** all three PRs carry their own copy of `app/admin-portal/page.tsx`, `components/admin/staff-action-dialog.tsx` (+ test),
`lib/api/admin.ts` (+ test) and `app/admin-portal/admin-portal.test.tsx`, so they add/add-conflict, and whichever lands last
decides the console's gating and styling. #277 is a superset of #275 (same page plus the Reports tab;
`lib/api/admin-users.ts` is a near-copy of `lib/api/admin.ts`). **Ask:** merge #275 first, then rebase #276 and #277 onto it so they touch only
their own tab, reuse #275's shell, `isHidden404` and dialog, and drop their copies.

**Mocks:** the PR bodies say mocks were rebuilt from `fe-integration-guide-admin.md` and `fe-integration-guide-support.md`.
Neither file exists (the real guides are `cofoundaz-api/docs/fe-integration-guide-admin-{users,tickets,reports,staff}.md`).
The fixtures are hand-written objects labelled "CAPTURED" (ids like `'sa-1'`, `'ws-test-1'`). None loads a file from
`cofoundaz-api/e2e/_captures/`. They are typed against the same TS types, so a wrong type stays green: the blank
workspace-name bug below passes every unit test. Fix: load the captured JSON (or paste it verbatim) in the tests.

### How it was walked

- **Stack (local, nothing touched staging/www or the shared docker stack):** API `origin/develop` in worktree
  `cofoundaz-api/wt/arw2-api`, Homebrew Postgres 17 + Redis on scratch ports (:55601/:56601), migrated from zero, uvicorn
  :8031 + worker, `LLM_PROVIDER=stub`, file mail backend, every key generated for the run (no `.env` read). FE: one
  detached worktree per PR head on `next dev` :3011 with `API_PROXY_TARGET=http://127.0.0.1:8031`, one PR at a time.
- **Accounts (throwaway `arw2-…@example.com`, placeholders):** seeded through the real API: Super Admin via
  `app.scripts.create_super_admin`, Admins with support, moderation and content scopes via `POST /super-admin/staff`
  (TOTP enrolled), founder "Femi Founder" (Rewalk Co), second founder (Other Co), a team member with no full name, a mentor,
  and one unverified user. Five tickets (one body `<script>alert(1)</script>`) and three reports (mentor comment with `<b>`,
  TM comment, AI reply).
- **A row passes** when the control, clicked in the browser pane, does what the brief says and the screen equals the raw
  API (same role, scripted `GET`) or the network log. 1440 × 900 and 375 × 812. Non-staff "no flash" was checked by
  sampling the page text every 25 ms while `/admin-portal` loaded in a frame, and by the server-rendered HTML.
- **Reviews:** a Sonnet contract review per PR (field by field against the guides and captures) and one Opus security
  review across all three (access gating, TOTP step-up, token storage, unsafe HTML, redirects). Findings below are
  marked **live** when reproduced in the walk; the rest are from code.

### #275: Admin Portal (`0f566558`): changes needed (small)

**Previous defects:** D5 FIXED (no bare `brand`; every `brand-*` shade used is defined; `ui/defined-colour-tokens.test.ts`
guards it) · D8 FIXED (list and detail equal the API: owner, plan, `2 / 1` seats, Starter/Free, usage meters, member
names and role labels) · D12 FIXED (toast `z-[70]` above the `z-50` modal, live) · D13 FIXED (header clean at 375,
scope chip visible) · D15 FIXED (Escape closes the user and workspace modals) · SO3 FIXED (renders `null`; founder and
team member see no console text at any frame; only `GET /admin/me` is called).

| # | file:line | Failure (what the user sees) | Fix | Sev |
|---|---|---|---|---|
| 275-1 | `app/admin-portal/page.tsx:1825`, `lib/api/admin.ts:110,142` | **Live:** the User Profile "Workspaces" row has no workspace name (shows only "Role: Founder · Starter · Free"). `GET /admin/users/{id}` sends `workspaces[].name`; the FE reads `workspace_name`. | Type and read `name` for profile memberships (the list's `primary_workspace.workspace_name` is correct). | Medium |
| 275-2 | `lib/api/admin.test.ts`, `app/admin-portal/admin-portal.test.tsx` | Mocks are hand-written, not captures, so 275-1 passes CI. | Load `e2e/_captures/admin_users/*.json`. | Medium |
| 275-3 | `lib/api/admin.ts` (Users `BillingFilter`) | **Live:** the Users billing chips offer only active / past due / trialing; Workspaces offers free and canceled too. | Add `free`, `canceled`. | Low |
| 275-4 | `app/admin-portal/page.tsx:517,543,569,595` | `console.error(…, reloadErr)` logs error objects from staff actions. | Remove, or log a message only. | Low |
| 275-5 | `lib/api/admin.ts` types | Unused but wrong: `subscription.billing_interval` (API `interval`), `connected_at`, `AdminMeResponse.full_name` (not sent). | Match the capture. | Low |
| 275-6 | `components/admin/staff-action-dialog.tsx:60-64` | Double-submit guard is React state, not a ref; a fast Enter + click could send twice (server rejects the reused code). Suspected. | Add a `submittingRef`. | Low |
| 275-7 | `app/admin-portal/page.tsx:162-178` | Any `/admin/me` failure (500, network) bounces a real staff member to `/dashboard` as if not staff. Suspected. | Redirect only on the hidden 404; show a retry on other errors. | Low |

**Rows (all PASS unless noted):** G1 signed out → `/login?next=/dashboard`, no staff call · G3 founder, G4 team member → `/dashboard`,
no flash · AP1 tiles = `/admin/dashboard/kpis` (2, +2, 100%, 0%, ₦0) · AP3 active nav, bars, buttons visible · AP8
Workspaces list = API · AP9 detail = API · AP10 member "View user" opens profile · AP11 profile: IP `127.0.0.1`, last
active, revoked sessions "Ended", status label "Pending verification"; **workspace name FAIL (275-1)** · AP12 9-char
reason blocks submit · AP13 wrong code → message, code cleared, still signed in · AP14 suspend → "Suspended", founder login
`INVALID_CREDENTIALS`, toast visible · AP15 reused code on Unsuspend rejected · AP16 Unsuspend · AP18 password reset mail +
60 s cooldown · AP19 Users list = API · AP21 search "Rewalk Co" → 3 · AP22 `billing_status=trialing` → empty · AP23 user with no
workspace · AP24 resend verification mail + cooldown · AP25 Admin on Super Admin profile: phone/sessions hidden, all
actions off · AP28 Workspaces stage/billing/search at 375 · AP29 header at 375 · AP30 no page overflow at 375 · AP31 step-up
dialog fits at 375 · R1 content Admin: Dashboard only · S38 Super Admin: Dashboard, Workspaces, Users, "Super admin" ·
S42 revoked mid-session → next call → `/dashboard`. Evidence `admin-rewalk-evidence/2026-12-14/ev-275-*.jpg`.

### #276: Support Tickets + Settings › Help (`9214155a`): changes needed

**Previous defects:** D1 FIXED (live: the Support tab opens, queue + flat thread) · D2 FIXED (live: thread and deep link
`/settings/help/{id}`) · D3 FIXED (live: `body` sent, 201, lands on the new thread T-1006) · D19 FIXED ("Last reply 1m
ago") · T3 respected (reply, note, assign, priority, resolve, reopen send no code; escalate needs a 10-500 reason).
**Regressed in this PR's copy of the portal shell:** D5, D12, D13, SO3 (see 276-1 to 276-4).

| # | file:line | Failure (what the user sees) | Fix | Sev |
|---|---|---|---|---|
| 276-1 | `app/admin-portal/page.tsx` (38 bare `brand` uses, e.g. `:474`, `:490`, `:510`, `:657`, `:993`; plus `bg-brand-subtle` `:510,:657`, which is undefined) | **Live (D5 back):** the active nav item, "View Support" and the Signups bars are invisible at 1440, and the active "Support" nav item at 375 is a blank row. | Rebase on #275 and take its shell (or use defined `brand-600`, `brand-50`, …). | High |
| 276-2 | `app/admin-portal/page.tsx:460-477` | **Live (SO3 back):** a founder opening `/admin-portal` sees "Verifying console access..." then "404 / This page could not be found." before the redirect; the text is in the server HTML for every visitor. | Render `null` while checking and when not staff (as #275). | Medium |
| 276-3 | `app/admin-portal/page.tsx:133,152` | Any 404, including coded ones like `USER_NOT_FOUND`, is treated as "staff revoked" and sends staff to `/dashboard`. | Reuse #275's `isHidden404` (uncoded 404 only). | Medium |
| 276-4 | `app/admin-portal/page.tsx:490` vs `:1326,:1524`; header `:503` | D12 back (toast `z-50`, same layer as the modals, earlier in the DOM). **Live D13 back:** at 375 "Admin Portal" wraps on top of the Admin pill. | Take #275's shell (`z-[70]`, `whitespace-nowrap`). | Medium |
| 276-5 | `components/admin/admin-support-view.tsx` (catches at `:279,:313,:378,:415,:443`) | A revoked support Admin stays on the console seeing errors instead of going to `/dashboard`. | Pass an `onRevoked` handler / check `isHidden404`. | Medium |
| 276-6 | `components/settings/help-tab.tsx:218-222` | **Live:** a server-side 422 on New ticket (forced with an invalid category) shows nothing at all. The API sends `field_errors` as an array `[{field, message}]`; the FE reads a `Record`. | Map the array by `field`; fall back to `error.message`. | Medium |
| 276-7 | `components/admin/admin-support-view.tsx:416,444` and `:1060-1115` | **Live:** on a resolved ticket, Priority and Assignee stay enabled and fail with a browser `alert()` ("This ticket is resolved. Reopen it first."). The reply form stays visible and errors on send. | Disable priority/assign/reply when `status==='resolved'` (show "Reopen to reply"); inline errors, not `alert()`. | Medium |
| 276-8 | `components/admin/admin-support-view.tsx:~1000-1030`, `:~1109` | `m.author.name` / `n.author.name` have no null guard (guide: author is null for a deleted staff account), so the thread would crash. `founder?.email` null gives "Sends an email to " with nothing after it. Not reproduced (needs a deleted account). | Type as nullable; fall back to "Deleted user". | Medium |
| 276-9 | `admin-support-view.tsx` reply/note textareas | No `maxLength` (5000) or counter on the staff side; a long reply gets a 422. | `maxLength={5000}` + counter. | Low |
| 276-10 | `admin-support-view.tsx:~410` | Priority change patches only `priority` locally; the SLA chip can show a stale due time until reload. | Use the returned detail. | Low |
| 276-11 | `admin-support-view.tsx` list fetch | **Live:** switching filters quickly showed a stale list (5 rows under "Due soon" where the API returns 0) until the next change. | Ignore out-of-order responses (request id / AbortController). | Low |
| 276-12 | `admin-support-view.tsx:~472` | Every 409 on escalate reads "already escalated". | Branch on `error.code`. | Low |
| 276-13 | `lib/api/admin-tickets.test.ts` | Note mock carries `author_kind`, which `note.json` doesn't send; mocks are hand-written (see Mocks). | Use the captures. | Low |

**Rows (all PASS unless noted):** staff (Super Admin, support Admin): Needs attention "5 support tickets open" · Support
tab opens (D1) · `<script>` ticket body renders as text, no `<script>` element (closes the SO5 gap) · reply (thread
refetched, auto-assigns) · internal note · priority P1 · assign to the support Admin · escalate (P1 + ESCALATED + note,
T8) · resolve with no code (T3) · **priority and reply on resolved FAIL (276-7)** · reopen with optional reason · canned
replies create / update / "Use this" · filters priority, category, SLA, Escalated, Unassigned, tabs Open/Mine/Resolved,
search (`query=`) · moderation Admin: no Support tab, count shown, no View Support button (by design, guide A9) ·
support Admin at 375: no overflow, **header overlap FAIL (276-4)**. Founder: list shows the workspace's tickets including the TM's
(T6), relative times · thread with "Cofoundaz Support", no notes · reply · reload of the deep link · another
workspace's ticket and a random id → "Ticket not found." with no leak · **server 422 shows nothing FAIL (276-6)** · valid
create → 201 → thread · resolved ticket shows "Replying reopens this ticket." and a reply reopens it (T7) · status
filters All/Open/Resolved · Help list + thread at 375. Mentor: Help shows no tickets of theirs. **Founder console flash
FAIL (276-2).** Not exercisable live: rate limits, 14-day `TICKET_CLOSED`, `due_soon`/`breached` (the guide marks these
unit-only). Evidence `ev-276-*.jpg`.

### #277: User Management + Reports (`8d3d0d01`): changes needed

**Previous defects:** D9 PARTIAL (list workspace/plan, session IP, `last_login_at`, revoked sessions, status labels fixed;
profile workspace name blank, live, same as 275-1) · **D11 NOT FIXED** (see 277-1) · D12 FIXED (`z-[70]`) · D13 FIXED
(clean at 375) · D14 FIXED live (after Dismiss the pane moves to the next open report; list highlight matches) · D15
FIXED · SO1 FIXED live (TM author reads "A team member", no email; AI author "AI Co-Founder") · SO3 FIXED live.

| # | file:line | Failure (what the user sees) | Fix | Sev |
|---|---|---|---|---|
| 277-1 | founder side (`components/ai/chat-message.tsx` and the roadmap/BB/Team comment threads) | **Live (D11, and F1-F8 from 2026-11-18):** founders have no Report action anywhere: no button, no `POST /reports`, no `GET /reports/mine`. The founder Report action shipped in the reverted #264 and is in none of the re-opened PRs. `chat-message.tsx` here only changes tap-target sizes. Without it the Reports queue can only fill through the API. | Re-submit the founder Report action (AI reply, roadmap/BB/Team comments, `reports/mine` on load) per `docs/fe-handoff/admin-reported-issues.md` part 1, in this PR or a separate one. | High |
| 277-2 | `app/admin-portal/page.tsx:1771`, `lib/api/admin-users.ts:110,142` | **Live:** the profile workspace name is blank (same as 275-1). | Read `name`. | Medium |
| 277-3 | `components/admin/admin-reports-view.tsx:~452,866-907` | **Live:** a moderator opening an item that was escalated and then removed by a Super Admin is offered "Restore Content"; submitting spends a code and returns "Only a Super Admin can decide an escalated report." | Hide Restore for non-Super Admins when the report has `escalation_reason`/`escalated_at`. | Medium |
| 277-4 | `components/admin/admin-reports-view.tsx:271,287` + action handlers | No revoked-staff redirect inside the Reports view (as 276-5). | Same as 276-5. | Medium |
| 277-5 | whole PR | Superset of #275 (duplicate shell, dialog, `admin-users.ts` copy of `admin.ts`) → conflicts with #275. | Rebase on #275; keep only Reports + users-specific code. | Medium |
| 277-6 | `admin-reports-view.tsx` counts | **Live:** the badges are stale after a decision made elsewhere (showed Escalated 1 / Closed 2 while the Closed list held 3). | Refetch `/admin/reports/counts` on tab switch / focus. | Low |
| 277-7 | `admin-reports-view.tsx` search | **Live:** a search over 120 characters gives 422 "Please check the highlighted fields." with nothing highlighted. | `maxLength={120}`. | Low |
| 277-8 | `admin-reports-view.tsx` decisions | No success feedback after Dismiss / Escalate / Remove / Restore (the item just moves). | Toast like the Users tab. | Low |
| 277-9 | `admin-reports-view.tsx` `handleEscalate`; `refreshAll:317` | Every 409 swallowed (incl. `REPORT_CLOSED`); two unguarded detail fetches can race after a decision (not seen live). | Branch on `error.code`; request-id guard. | Low |
| 277-10 | `lib/api/admin-reports.ts`; `py-0.2` | Summary type omits `note`, `author`, `escalated_at`; `escalated_by`/`decided_by` omit `email`. `py-0.2` is not a Tailwind class. | Match the capture; fix the class. | Low |
| 277-11 | `components/admin/staff-action-dialog.tsx:85` (this PR's copy) | A 403 with no error code is shown as "code already used". | Show the API message. | Low |

**Rows (all PASS unless noted):** moderation Admin: lands on `/admin-portal`; nav Dashboard + Reports; counts 3/0/0 =
API · type, reason and search filters sent and applied · detail: snippet and note as plain text (`<b>` literal),
reporter name + email, author name only · Dismiss (9-char reason blocks, valid → 2/0/1) · Escalate → "Waiting for a Super
Admin", no actions · Remove: wrong code → message + code cleared; right code → 0/1/2 · **Restore on escalated item
FAIL (277-3)** · Super Admin: Users profile (**workspace name FAIL 277-2**), Restore the removed mentor note → "Restored",
Restore gone · Reports at 375, no overflow, header clean. Founder: `/admin-portal` → `/dashboard`, no flash; AI chat shows
"Removed by moderation" (F16); **no Report action, no `/reports/mine` (277-1)**. Evidence `ev-277-*.jpg`.

### Security review (Opus, all three PRs)

No blocker. All three: `/admin/me` is called before any other staff endpoint; the existing `apiClient` signs out only on
401, so a 403 `STEP_UP_INVALID` never signs anyone out (live); no localStorage/sessionStorage/cookie writes for tokens,
codes or staff data; no `dangerouslySetInnerHTML`, `innerHTML`, markdown renderer or user-built `javascript:` href;
ticket bodies, notes and report snippets render as plain React text (live); the TOTP code is 6 digits only, cleared on
every failure, never logged, `autoComplete="one-time-code"`; 429 disables submit; the dialog unmounts on close so a
code can't carry over. Reports send the author as `{id, name}` with no email. Gating findings: 276-2, 276-3, 276-5, 277-4
(medium), 275-6, 275-7, 277-11 (low).

### Out of scope, for the lead (not Samuel's)

- **Revoked-then-reinstated staff land on `/onboarding`.** While revoked, the support Admin's session opened `/onboarding`, which
  created a draft workspace (`active_workspace_id` set). After being reinstated, every sign-in goes to `/onboarding`
  instead of the console. Develop's sign-in routing + API `onboarding/state` (SO4 area); suggest the API refuse to create
  a workspace for anyone with a `platform_staff` row (revoked included) or clear it on reinstate.
- **API worker:** `marketplace.timers` fails every run on develop `646ff06e` ("Can't operate on closed transaction inside
  context manager"), seen in the scratch worker log.
- #278 Super Admin (D4, D6, D7, D10, D16-D18, SO2) still waits for Samuel.

## 2026-11-18: first re-walk of the merged FE (reverted in FE #267)

**Date:** 2026-11-18. **Walked:** FE `develop` `821ddfa` (Samuel's #256 Portal, #263 Support Tickets, #264 User
Management + Reports + founder Report action, #266 Super Admin), against API `develop` `4d5d60d6` (head migration 0109).
**Branch for this doc:** `docs/admin-rewalk` (docs only, PR to `develop`).

**Verdict: FAIL. Not ready for `main`/www.** 114 rows: **85 pass, 25 fail, 3 blocked, 1 not run.** Four blockers
crash a page or stop a whole feature (the staff Support tab, the founder's ticket thread, founder ticket creation and the
Super Admin Billing overrides tab). One theme explains most failures: the FE types were written by guessing field names
instead of copying the API guides' captured bodies, and the unit tests mock the same guessed shapes, so CI was green
while the live pages break. The rest is one undefined colour token (`brand`) used 105 times, which makes primary buttons,
active nav items and the flag ON switch invisible.

| Role | Pass | Fail | Blocked | Not run |
|---|---|---|---|---|
| Signed out | 2 | 0 | 0 | 0 |
| Founder (F) | 13 | 4 | 1 | 0 |
| Team member (TM) | 2 (+2 shared with M) | 0 | 0 | 0 |
| Mentor (M) | 3 (+2 shared with TM) | 0 | 0 | 0 |
| Admin, support scope | 22 (+1 on /super-admin) | 9 | 1 | 1 |
| Admin, content scope | 1 | 0 | 0 | 0 |
| Admin, moderation scope | 10 | 1 | 0 | 0 |
| Super Admin (SA) | 29 | 11 | 1 | 0 |

### How it was walked

- **Stack (local only, nothing touched staging, www or the shared docker stack):** API `origin/develop` in its own
  worktree (`cofoundaz-api/wt/arw-api`), migrated from zero on a scratch Postgres + Redis (`arw-pg` :55501,
  `arw-redis` :56501), uvicorn on :8030 plus the worker, stub LLM, file email backend. Every key (SECRET_KEY, the Fernet
  keys) was generated for the run; no `.env` was read. FE: this worktree on `next dev` :3007 with
  `API_PROXY_TARGET=http://127.0.0.1:8030`.
- **Accounts (throwaway, `arw-…@example.com`, placeholders):** seeded through the real API (signup, email verify from
  the captured mail, onboarding, invitations). Staff enrolled TOTP through `/auth/mfa/totp/setup`; the first Super Admin
  came from `python -m app.scripts.create_super_admin` (the documented operator path), the four Admins (support,
  moderation, content, second support) were invited through `POST /super-admin/staff`. Authenticator codes came from a
  local script holding the generated secrets, which never reused a code.
- **A row passes** when the control, clicked in the browser pane, does what the brief says and the screen equals the raw
  API (same role, `GET` from a script) or the network log. 1440 × 900 and 375 × 812. Evidence: screenshots in
  `admin-rewalk-evidence/`, plus "network log" where the proof is the request list.
- Briefs walked against: `docs/fe-handoff/admin-portal.md`, `super-admin.md`, `super-admin-flags-billing.md`,
  `admin-support-tickets.md`, `admin-reported-issues.md`; contracts: `cofoundaz-api/docs/fe-integration-guide-admin-*.md`.

### Defects for Samuel

Each: page, steps, expected, actual, severity. File pointers are where the wrong shape lives; the fix is to match the
guide's captured body, then make the unit-test mocks use the guide's capture too.

#### Blockers

**D1. Admin Portal › Support tab crashes on open (every staff member).**
Steps: sign in as any support Admin or the Super Admin, open `/admin-portal`, click Support (or "View Support").
Expected: ticket queue + thread pane (brief `admin-support-tickets.md` part 2).
Actual: the whole page crashes, `TypeError: Cannot read properties of undefined (reading 'number')` at
`components/admin/admin-support-view.tsx:793`. The FE types the thread as `{ticket: {...}, messages, notes}`
(`lib/api/admin-tickets.ts:72`), the API returns a flat ticket (guide capture `staff_detail_new`). The tab auto-opens the
first ticket, so nothing in Support can be used: filters, reply, canned responses, notes, assign, priority, escalate,
resolve, reopen and Manage replies are all unreachable (rows AP6, AP7). Evidence `ap-support-crash-1440.jpg`.

**D2. Settings › Help: opening any ticket crashes the founder's Settings page; the deep link crashes too.**
Steps: founder → Settings › Help → click T-1001; or open `/settings/help/{id}`.
Expected: the thread, messages oldest first, reply box.
Actual: `TypeError ... (reading 'status')` at `components/settings/help-tab.tsx:300`. Same nesting mistake in
`lib/api/support.ts:38` (`FounderTicketDetail.ticket`). Reply, reopen-by-reply, `TICKET_CLOSED` and "Ticket not found"
are unreachable (F11, F12, F15). Evidence `f-help-thread-crash-1440.jpg`, `f-help-deeplink-crash-1440.jpg`.

**D3. Settings › Help: a founder can never create a ticket.**
Steps: Help › New ticket, pick a category, subject "abc rewalk new ticket", any message, Submit.
Expected: 201, then the thread.
Actual: 422 every time, banner "Please check the highlighted fields." with nothing highlighted. The FE sends `message`
(`lib/api/support.ts:51` `CreateTicketPayload`); the API and guide want `body`. (The brief's wording "message (1-5000)"
describes the field's label; the guide's body is the contract.) Row F14, evidence `f-help-create-422-1440.jpg`.

**D4. Super Admin › Billing overrides crashes once a workspace has a subscription row.**
Steps: SA → Billing overrides → search "Other" → select → Grant credit 500 with a reason and code.
Expected: history row, "Credits granted in total: 500".
Actual: the credit is saved (200) and the reload `GET` succeeds, then the console crashes: "Objects are not valid as a
React child (found: object with keys {key, name})". `lib/api/admin-super.ts:92` types `subscription.plan` as a string;
the API (guide `admin-billing` capture) sends `{"key","name"}`. Every workspace that ever opened Billing has a
subscription row, and the first override creates one, so the tab is unusable for real data. Refund, mark-done, comp,
extend-trial and replay could not be walked (S34, S36). Evidence `sa-billing-crash-after-credit-1440.jpg`.

#### High

**D5. Undefined colour token `brand`: primary buttons, the active nav item, the flag ON switch and chart bars are
invisible.** Steps: open any Admin, Super Admin or Help screen. Expected: visible primary actions and state.
Actual: `bg-brand`, `text-brand`, `ring-brand`, `border-brand` (105 uses in 12 files: `app/admin-portal/page.tsx` 29,
`super-admin-flags-view.tsx` 13, `super-admin-billing-view.tsx` 12, `help-tab.tsx` 11, `super-admin-audit-view.tsx` 10,
`admin-support-view.tsx` 9, …) resolve to nothing, because the theme defines only `brand-*` shades (`bg-brand-strong`,
`bg-brand-100`, …). Result: white text on a transparent background. Seen on: the active Admin/Super Admin nav item
(desktop and mobile menu), "View Support", "Search", "Apply filters", "Add staff member", "New feature flag",
"New ticket", every step-up dialog's submit button, the selected billing chip, the **flag ON switch and the selected
rollout %** (a Super Admin can't see whether a kill switch is on, S29), and the Signups bars on the dashboard chart
(13 signups drawn as nothing). Rows AP3, AP5, AP16, AP31, S1, S29, S43, F9, F17. Evidence
`ap-dashboard-admin-support-1440.jpg`, `sa-flag-on-invisible-switch-1440.jpg`.

**D6. Super Admin › Feature flags: the allow-list can never be saved, and an existing allow-list shows as empty.**
Steps: edit a flag → search "Rewalk" → add Rewalk Co → reason + code → Save.
Expected: saved; card "Affects 1".
Actual: 422 "Please check the highlighted fields." The FE sends `workspace_ids`
(`components/super-admin/super-admin-flags-view.tsx:197-202`); the API wants `workspace_allowlist` (guide
`admin-flags`). It also reads `editingFlag.workspace_ids`, so a list set elsewhere would display as "No workspaces
restricted". Row S32, evidence `sa-flag-allowlist-search-1440.jpg`.

**D7. Super Admin › Audit log: three of four filters do nothing, and the export ignores them too.**
Steps: Audit log → set Action "staff.revoke", or Actor = an email, or Start date 2030-01-01 → Apply.
Expected: rows filtered as the API does (guide: `actor_id` uuid, `action` exact or `prefix.`, `workspace_id`,
`date_from`, `date_to`).
Actual: the Action dropdown values are invented (`staff.invite`, `staff.edit`, `staff.revoke`, `user.suspend`,
`audit.export`, `flag.create`…) while the API writes `staff.invited`, `staff.updated`, `staff.revoked`,
`user.suspended`, `audit.exported`…, so every choice returns nothing. Actor is sent as `actor=<email>` and the dates as
`start_date`/`end_date`, which the API ignores, so the list stays unfiltered (`lib/api/admin-super.ts:189-195` and the
same at `:243-249` for the export). Only Workspace works. Rows S14, S15, S16, S23.

#### Medium

**D8. Admin Portal › Workspaces: owner, plan, seats and subscription don't match the API.**
List: owner "-" on every row (API `owner_name`, `owner_email`), Plan "-" (API `plan_key: "starter"`). Detail: Owner "-";
Seats "/ Unlimited" while the API says `usage.seats_used: 2, seats_limit: 1`; Plan tier and Billing status blank (API
`subscription.plan_name`, `status`); usage meters not shown at all (API `usage{…}`); member rows show the email as the
name though `full_name: "Femi Founder"` is set. Cause: `lib/api/admin.ts:39-108` invents `owner{}`, `plan`,
`members_count`, `usage_meters`. Rows AP8, AP9; evidence `ap-workspaces-1440.jpg`, `ap-workspace-detail-1440.jpg`.

**D9. Admin Portal › Users: workspace, plan, IP and last-active are wrong.**
List: Workspace column "-" for everyone (API `primary_workspace.workspace_name`), Plan "-" (`plan_key`). Profile: every
session "Unknown IP" (API `ip: "127.0.0.1"`), Last active "-" (API `last_login_at`), workspace plan "Free Free", revoked
sessions not marked as ended (API `revoked_at`; FE reads `ended_at`). Status shows raw "Pending_verification". Rows AP11,
AP19; evidence `ap-user-profile-founder-1440.jpg`.

**D10. Feature flags: "Affects 0 of 0 workspaces".** The total comes from the list root `total_workspaces` (6 here),
not from each flag. Row S24.

**D11. AI Co-Founder chat forgets "Reported" after a reload.** The chat never calls `GET /reports/mine` (roadmap thread,
BB drawer and Team comments do), so the Report action comes back on a reported reply. Brief part 1 "Reported state".
Row F4.

**D12. Admin Portal: success toasts are hidden under the profile modal.** "{email} is suspended.", "Reset email sent."
etc. render (`role=status`, z-50) behind the modal overlay, so the staff member never sees them. Row AP17, evidence
`ap-reset-cooldown-toast-hidden-1440.jpg`.

**D13. Admin Portal header at 375:** "Admin Portal" wraps on top of the role pill and the scope chip is not visible.
Row AP29, evidence `ap-dashboard-375.jpg`.

#### Low

- **D14. Reports detail keeps Dismiss / Escalate / Remove on a report you just closed** (until you switch tab); the API
  would answer `REPORT_CLOSED`. Row R8, `ap-reports-dismissed-stale-actions-1440.jpg`.
- **D15. Escape doesn't close the user profile modal,** and keystrokes meant for the search box are swallowed while it is
  open. Row AP26.
- **D16. Expanding an audit row widens the page to 1536 px at 1440** (Export and Reason pushed off screen). Row S19,
  `sa-audit-expanded-overflow-1440.jpg`.
- **D17. New flag key is silently rewritten** (`Bad-Key` → `badkey`) instead of showing the field error, and
  Description is required although the API defaults it to "". Row S25.
- **D18. Staff scope toggles expose no state** (no `aria-pressed`), colour only. Row S12.
- **D19. Copy:** Help "last reply" is an absolute date (brief: relative); workspace member role shows "Team_member".

### Security observations

| # | Severity | Owner | Observation |
|---|---|---|---|
| SO1 | Medium | API (lead call) | **FIXED 2026-11-18** (API `fix/staff-report-author-and-onboarding`: nameless authors read "A team member"). **Reports detail shows the comment author's email to moderators.** When the author has no full name, `GET /admin/reports/{id}` puts the email in `author.name` (`"name":"arw-tm-…@example.com"`). D-ADM-9 / the brief say "author name only". The FE renders what it gets, so this needs an API fallback (e.g. "A teammate", as `/team/comments` does). Evidence `ap-reports-open-mod-1440.jpg`. |
| SO2 | Medium | FE (D7) | **Audit export silently drops the actor and date filters.** A Super Admin who filters to one actor or one day and exports gets up to 5,000 rows of everyone (with emails) instead. It stays traceable (the `audit.exported` row records the real, empty filters) but it is more personal data leaving the system than the person chose. |
| SO3 | Low | FE | **Non-staff see the console exists for a moment.** Founder, TM, mentor and signed-out visits briefly render "Verifying console access..." (`/admin-portal`) or "Loading console..." then "404 - Not Found" (`/super-admin`) before the redirect. The brief says no flash. No staff data is requested (only `GET /admin/me`, which 404s), so nothing leaks beyond the console's existence. |
| SO4 | Low | API / product | **FIXED 2026-11-18** (API `fix/staff-report-author-and-onboarding` + FE `fix/staff-skip-onboarding`, `docs/sop/staff-skip-onboarding.md`: staff land on the console, onboarding refuses staff, KPIs skip staff-owned workspaces). **Every staff sign-in lands on `/onboarding`, which creates an empty workspace owned by the staff member.** At the end of this walk 5 of the 7 workspaces belonged to staff accounts (2 real founders); it inflates the KPIs (total workspaces, activation rate) and makes staff "founders" of ghost workspaces. Not Samuel's; worth a lead decision (send staff to the console, or don't create a workspace on `GET /onboarding/state`). |
| SO5 | Info | FE | **Held up under test:** no staff endpoint is called for anon, F, TM or M (only `/admin/me`); 403 `STEP_UP_INVALID` never signs anyone out and always clears the code; codes are single-use; 5 wrong codes → 429 with submit disabled; revoke takes effect on the next request and lands the person on `/dashboard`; a revoked person is reinstated into the same row; Admins can't act on Super Admin profiles; content-scope Admins see no Users/Workspaces/Support/Reports; moderators can't decide escalated reports; CSV formula cells are escaped (`'=HYPERLINK(...)`); report notes with `<b>` render as text. Ticket bodies (one seeded with `<script>`) could not be checked for plain-text rendering because of D1/D2. |
| SO6 | Info | FE | Team members see colleagues' emails on Team › Members and Comments (allowed: F + TM, decision 2026-11-12); mentors see no emails anywhere walked, and have no Team page. |

### Not covered, and why

- Every Support tab control and the founder ticket thread (blocked by D1, D2).
- Billing refund / mark done / comp / extend trial / replay / `PAID_SUBSCRIPTION` (blocked by D4; refunds also need a
  paid invoice, which a local stack without Paystack can't produce).
- Users and Workspaces "Load more": 13 users and 7 workspaces are under the page size of 20 (Audit Load more passed).
- Report and ticket rate limits (10/hour, 5/hour) and the 503 `EMAIL_DELIVERY_FAILED` path: not exercised.
- Founder Billing (part C of the flags-billing brief) was built by the lead's team in #226 and walked then; not repeated.

### Rows

| # | Control | Role | Width | Expected | Actual | Result | Evidence |
|---|---|---|---|---|---|---|---|
| G1 | /admin-portal signed out | anon | 1440 | /dashboard, no console, only /admin/me | /admin/me 404 → /dashboard → /login?next=/dashboard; no other staff call | PASS | network log |
| G2 | /super-admin signed out | anon | 1440 | same | same | PASS | network log |
| G3 | /admin-portal founder | F | 1440 | /dashboard, no message | /admin/me 404 → /dashboard | PASS | network log |
| G4 | /admin-portal TM, mentor | TM, M | 1440 | same | same | PASS | network log |
| G5 | /super-admin TM, mentor | TM, M | 1440 | same | same | PASS | network log |
| G6 | /super-admin as Admin (support) | Admin | 1440 | /dashboard | /admin/me 200 role admin → /dashboard → /onboarding (staff account has no workspace) | PASS | network log |
| AP1 | Dashboard tiles | Admin(support) | 1440 | equal /admin/dashboard/kpis, no delta when null | 3 / +3 in 30 days / 66.7% "No delta available" / 0% / ₦0 match API | PASS | ap-dashboard-admin-support-1440.jpg |
| AP2 | Role + scope chips | Admin(support) | 1440 | "Admin" + one chip per scope | "Admin" + "support" chip | PASS | read_page |
| AP3 | Active nav tab, View Support button, Signups bars | Admin(support) | 1440 | visible | invisible: `bg-brand` undefined token, transparent bg + white text | FAIL | ap-dashboard-admin-support-1440.jpg |
| AP4 | Dashboard Refresh button | Admin(support) | 1440 | refetch | refetches /admin/me, kpis, attention | PASS | network log |
| AP5 | Needs attention + View Support | Admin(support) | 1440 | "{open} support tickets open", links to Support | "5 support tickets open" (5 seeded); button invisible (bg-brand) but works | PASS (visual FAIL under AP3) | ap-dashboard-admin-support-1440.jpg |
| AP6 | Support tab opens | Admin(support) | 1440 | queue + thread | page crashes: TypeError reading `ticket.number`; FE expects `{ticket:{...}}`, API returns a flat ticket (guide `staff_detail_new`) | FAIL (blocker) | ap-support-crash-1440.jpg |
| AP7 | Every other Support control (filters, open, reply, canned, assign, priority, escalate, resolve, reopen, notes, Manage replies) | Admin(support) | 1440/375 | per brief | not reachable: the tab crashes on first load (auto-opens the first ticket) | BLOCKED by AP6 | - |
| AP8 | Workspaces list | Admin(support) | 1440 | rows equal API | name/stage/seats/last active match; owner "-" for all (API has owner_name/owner_email); Plan "-" for all (API plan_key "starter") | FAIL | ap-workspaces-1440.jpg |
| AP9 | Workspace detail | Admin(support) | 1440 | fields equal API, no actions | Owner "-"; Seats "/ Unlimited" (API seats_used 2, seats_limit 1); Plan tier + Billing status blank (API Starter/free); usage meters not shown; member names show email (API full_name "Femi Founder"); no action buttons (pass) | FAIL | ap-workspace-detail-1440.jpg |
| AP10 | Workspace member "View user" | Admin(support) | 1440 | opens user profile | switches to Users and opens profile | PASS | ap-user-profile-founder-1440.jpg |
| AP11 | User profile | Admin(support) | 1440 | fields equal API; buttons follow `can` | buttons match `can` exactly; IP "Unknown IP" (API `ip` 127.0.0.1); Last active "-" (API last_login_at set); workspace plan shows "Free Free"; revoked sessions not marked ended | FAIL (data) / PASS (can) | ap-user-profile-founder-1440.jpg |
| AP12 | Suspend, 9-char reason | Admin(support) | 1440 | blocked with counter | submit disabled, "9 / 500 chars (min 10)" | PASS | ap-stepup-suspend-open-1440.jpg |
| AP13 | Suspend, wrong code | Admin(support) | 1440 | message, still signed in, code cleared | 403 STEP_UP_INVALID → brief's copy shown, code field emptied, still on console | PASS | ap-stepup-wrong-code-1440.jpg |
| AP14 | Suspend, correct code | Admin(support) | 1440 | toast, Suspended, user locked out | 200; chip "Suspended"; buttons follow new `can`; founder login now INVALID_CREDENTIALS; all 3 sessions revoked in API | PASS | ap-suspended-profile-1440.jpg |
| AP15 | Reused code straight after an action | Admin(support) | 1440 | wait message, still signed in | 403, message shown, still signed in | PASS | network log |
| AP16 | Unsuspend | Admin(support) | 1440 | status back | 200, chip "Active"; Unsuspend submit button invisible (bg-brand) | PASS (visual FAIL under AP3) | - |
| AP17 | Success toasts | Admin(support) | 1440 | toast visible | toast is in the DOM ("Reset email sent.") but sits under the profile modal overlay; user never sees it | FAIL | ap-reset-cooldown-toast-hidden-1440.jpg |
| AP18 | Send password reset | Admin(support) | 1440 | email arrives; off 60 s | "Reset your password" mail to the founder; button "Reset password (59s)" disabled | PASS | ap-reset-cooldown-toast-hidden-1440.jpg |
| AP19 | Users list | Admin(support) | 1440 | rows equal API | names, billing, activity, account match; Workspace column "-" for every user (API primary_workspace.workspace_name set, FE reads `name`); Plan "-" (API plan_key); status shows raw "Pending_verification" | FAIL | read_page dump |
| AP20 | Users search by email ("founder2") | Admin(support) | 1440 | rows equal API | 1 row, Ola Other | PASS | network log |
| AP21 | Users search by workspace name ("Rewalk Co") | Admin(support) | 1440 | rows equal API | founder, TM, mentor (3 rows) | PASS | network log |
| AP22 | Billing chips (All, Active, Past due, Trialing) + activity filter | Admin(support) | 1440 | server filters applied | `billing_status=trialing` → "Nothing matches that search."; `activity=dormant` → 3 dormant users; All billing clears | PASS | network log |
| AP23 | User with no workspace | Admin(support) | 1440 | "-", no crash | "-" in list; profile "No workspaces joined." | PASS | ap-resend-verification-cooldown-1440.jpg |
| AP24 | Resend verification | Admin(support) | 1440 | email arrives; off 60 s | "Verify your email" mail to the unverified user; button "Resend email (51s)" disabled | PASS | ap-resend-verification-cooldown-1440.jpg |
| AP25 | Admin opens a Super Admin's profile | Admin(support) | 1440 | sessions hidden, all actions off | phone + sessions "Hidden for staff accounts"; all four actions disabled | PASS | ap-admin-views-superadmin-profile-1440.jpg |
| AP26 | Escape key on profile modal | Admin(support) | 1440 | closes | does not close; the next search keystrokes were swallowed | FAIL (low) | - |
| AP27 | Users Load more | Admin(support) | 1440 | uses meta.next_cursor | not exercisable: 13 users < page size 20 | NOT RUN | - |
| AP28 | Workspaces search + stage + billing filters | Admin(support) | 375 | server filters applied | `stage=idea` → 2 rows; `+billing_status=trialing` → "Nothing matches that search."; `query=Other` → Other Co | PASS | network log |
| AP29 | Header at 375 | Admin(support) | 375 | no overlap or clipping | "Admin Portal" wraps over the "Admin" pill; the scope chip is not visible | FAIL | ap-dashboard-375.jpg |
| AP30 | Tables at 375 (Users, Workspaces) | Admin(support) | 375 | scroll inside card, no page overflow | page 375 = viewport; tables 719 px scroll inside an overflow-x:auto card | PASS | ap-users-375.jpg, ap-workspaces-375.jpg |
| AP31 | Profile + step-up dialog at 375 | Admin(support) | 375 | every control reachable | both fit; Cancel and close work; active chip "All billing", Search button and primary submit invisible (AP3) | PASS (visual FAIL under AP3) | ap-profile-375.jpg, ap-stepup-375.jpg |
| F1 | AI chat: Report on assistant reply only | F | 1440 | flag on ready assistant messages, never on own prompt | one "Report reply" button, on the AI reply only | PASS | f-ai-report-dialog-1440.jpg |
| F2 | Report dialog: "Something else" needs a note | F | 1440 | note required | label switches to "Note *", Submit disabled until typed | PASS | f-roadmap-report-other-note-required-1440.jpg |
| F3 | Report AI reply (abusive + note) | F | 1440 | 201, toast, "Reported" | 201; toast "Thanks, we'll take a look"; label "Reported" | PASS | f-ai-reported-toast-1440.jpg |
| F4 | AI chat "Reported" survives a reload | F | 1440 | GET /reports/mine on load, label stays | /reports/mine never called on /ai; Report offered again after reload | FAIL | network log |
| F5 | Report the same reply again | F | 1440 | 409 ALREADY_REPORTED treated as success | 409 → dialog closes, toast, "Reported" | PASS | network log |
| F6 | Roadmap comment thread: Report on others' comments, not own | F | 1440 | per brief | Report on mentor + TM comments; own new comment shows Edit/Delete and no Report | PASS | f-roadmap-reported-1440.jpg |
| F7 | Roadmap: report with "Something else" + note | F | 1440 | 201, Reported, /reports/mine refetch | 201, "Reported", /reports/mine refetched | PASS | f-roadmap-reported-1440.jpg |
| F8 | Business Builder comment drawer: Report (privacy) | F | 1440 | 201, Reported | 201, toast, "Reported" | PASS | f-bb-reported-1440.jpg |
| F9 | Settings › Help list | F | 1440 | number, subject, category label, status, last reply | 5 rows T-1001..T-1005 match API; "last reply" is an absolute date, not relative; "New ticket" button invisible (bg-brand) | PASS (minor) | f-help-list-1440.jpg |
| F10 | Help status filter All / Open / Resolved | F | 1440 | `status=` sent | `status=resolved` → empty state, `status=open` → 5 | PASS | network log |
| F11 | Open a ticket thread | F | 1440 | thread view | Settings page crashes: TypeError reading `ticket.status`; FE expects `{ticket, messages}`, API returns a flat ticket | FAIL (blocker) | f-help-thread-crash-1440.jpg |
| F12 | Deep link /settings/help/{id} | F | 1440 | thread view | same crash | FAIL (blocker) | f-help-deeplink-crash-1440.jpg |
| F13 | New ticket: 2-char subject | F | 1440 | field error | "Subject must be between 3 and 200 characters." client-side | PASS | - |
| F14 | New ticket: valid submit | F | 1440 | 201, go to thread | 422 every time: FE sends `message`, API and guide want `body`; banner "Please check the highlighted fields." with nothing highlighted | FAIL (blocker) | f-help-create-422-1440.jpg |
| F15 | Thread reply, reopen-by-reply, TICKET_CLOSED, "Ticket not found" | F | 1440/375 | per brief | not reachable (F11) | BLOCKED by F11 | - |
| M1 | Roadmap thread as mentor | M | 1440 | Report on others' comments only; no member emails | Report on founder + 2 TM comments; own comment shows Edit, no Report; no email on the page | PASS | read_page |
| M2 | Team page as mentor | M | 1440 | no access | "You don't have access to this page." | PASS | - |
| M3 | Settings › Help as mentor | M | 1440 | only own tickets | empty state (no tickets of theirs) | PASS | - |
| T1 | Settings › Help as TM | TM | 1440 | only own tickets | only T-1005 (their own) | PASS | - |
| T2 | Team › Comments index as TM (changed in #264) | TM | 1440 | Report on others' comments, not own | Report on mentor + founder comments; none on own two; emails visible to TM (allowed, F+TM) | PASS | tm-team-comments-report-1440.jpg |
| R1 | Admin(content) nav | Admin(content) | 1440 | no Users/Workspaces/Support/Reports | nav = Dashboard only; no "View Support" link; header "Admin" + "Content" | PASS | read_page |
| R2 | Admin(moderation) nav | Admin(mod) | 1440 | Reports visible, no support tabs | nav = Dashboard, Reports | PASS | ap-reports-open-mod-1440.jpg |
| R3 | Reports tabs + badges | Admin(mod) | 1440 | equal /admin/reports/counts, refetch after actions | Open 6 / Escalated 0 / Closed 0 = API; refetched after each action (5/0/1 → 4/1/1 → 3/1/2) | PASS | ap-reports-open-mod-1440.jpg |
| R4 | Type filter, reason filter, search | Admin(mod) | 1440 | server params | `type=ai_message`, `type=comment`, `reason=spam`, `query=landing` all sent and applied | PASS | network log |
| R5 | Detail pane | Admin(mod) | 1440 | snippet as text, reporter name+email, author name only, "AI Co-Founder" for AI | snippet + note rendered as plain text (`<b>` shown literally); reporter name+email; AI author "AI Co-Founder"; comment author shown as an email (API sends the email in `author.name` when the author has no full name; see security notes) | PASS (FE) | ap-reports-open-mod-1440.jpg |
| R6 | Dismiss, 9-char reason | Admin(mod) | 1440 | blocked | submit disabled | PASS | - |
| R7 | Dismiss, valid reason | Admin(mod) | 1440 | 200, refetch list/counts/detail | 200; Open 6→5, Closed 1; audit history shows decision + reason | PASS | ap-reports-dismissed-stale-actions-1440.jpg |
| R8 | Actions on a just-decided report | Admin(mod) | 1440 | no Dismiss/Escalate/Remove on a closed report | detail pane keeps showing Dismiss, Escalate and Remove after Dismiss and after Remove until you switch tab (Closed tab itself shows only Restore) | FAIL (low) | ap-reports-dismissed-stale-actions-1440.jpg |
| R9 | Escalate | Admin(mod) | 1440 | moves to Escalated; moderator sees "Waiting for a Super Admin", no actions | as expected; escalation reason in audit history | PASS | ap-reports-escalated-waiting-1440.jpg |
| R10 | Remove, wrong code | Admin(mod) | 1440 | STEP_UP_INVALID message, code cleared, still signed in | 403 → brief copy, field cleared, still on console | PASS | network log |
| R11 | Remove, correct code | Admin(mod) | 1440 | 200; sibling reports leave Open | 200; status Removed; Open 4→3 | PASS | ap-reports-removed-1440.jpg |
| R12 | Closed tab | Admin(mod) | 1440 | status chips; Restore only on removed | "Dismissed"/"Removed" chips; Restore shown on the removed one only | PASS | ap-reports-closed-restore-1440.jpg |
| F16 | AI chat after removal | F | 1440 | muted "Removed by moderation" (API text), no copy/report/regenerate/feedback | as expected; no actions on the removed message | PASS | f-ai-removed-by-moderation-1440.jpg |
| F17 | Help list + Roadmap at 375 | F | 375 | no page overflow | page width 375 on both; "New ticket" button invisible (AP3) | PASS (visual FAIL under AP3) | f-help-list-375.jpg |
| S1 | Open /super-admin as Super Admin | SA | 1440 | banner on every tab, no mock data | banner "All actions on this console are permanently logged." on every tab; nav Overview, Feature flags, Billing overrides, Staff access, Audit log, Security (flags + billing per the flags-billing brief); active nav item invisible (AP3) | PASS (visual FAIL under AP3) | sa-overview-1440.jpg |
| S2 | Overview | SA | 1440 | Workspaces tile = kpis; last 5 audit rows = API | tile 6 / "+6 in 30 days"; 5 rows with action, actor email, reason ("-" when null), time | PASS | sa-overview-1440.jpg |
| S3 | Staff list | SA | 1440 | rows = API; no MFA column; no actions on own or revoked rows | as expected; email shown when full_name null | PASS | sa-staff-1440.jpg |
| S4 | Add: no account | SA | 1440 | API message, nothing added, code cleared | "No account with that email. They need to sign up first."; code cleared; stayed on console despite the 404 status | PASS | - |
| S5 | Add: no authenticator | SA | 1440 | API message | 422 "Staff must have an authenticator app turned on. Ask them to enable it first." | PASS | - |
| S6 | Add with no scope | SA | 1440 | blocked | submit disabled with all scopes off | PASS | sa-add-staff-dialog-1440.jpg |
| S7 | Add Admin with two scopes | SA | 1440 | toast, two chips | 201; toast "{email} added."; chips Moderation + Support | PASS | sa-staff-added-two-scopes-1440.jpg |
| S8 | Reuse a code straight after an action (Edit) | SA | 1440 | wait message, still signed in | 403 → brief copy, still signed in | PASS | network log |
| S9 | Edit scopes | SA | 1440 | saved, reload shows it | PATCH 200; after reload chip = Content | PASS | - |
| S10 | Revoke | SA | 1440 | toast; their next staff call 404 | toast "Access revoked."; row "Revoked", no actions; that account's GET /admin/me → 404 | PASS | sa-staff-revoked-1440.jpg |
| S11 | Add the revoked person again | SA | 1440 | same row returns active | 201; one row, active, Support | PASS | - |
| S12 | Scope toggle buttons | SA | 1440 | state exposed to assistive tech | selected state is colour only (no aria-pressed) | FAIL (low, a11y) | - |
| S13 | Audit list | SA | 1440 | columns When, Actor, Action, Target, Reason; "-" for nulls | as expected; target = entity_type:entity_id | PASS | sa-audit-1440.jpg |
| S14 | Audit: Action filter | SA | 1440 | rows = API for each action | dropdown values are invented (`staff.invite`, `staff.edit`, `staff.revoke`, `user.suspend`, `audit.export`, `flag.create`…); the API writes `staff.invited`, `staff.updated`, `staff.revoked`, `user.suspended`, `audit.exported`…; `action=staff.revoke` returns 0 rows while a `staff.revoked` row exists | FAIL | network log + DB action list |
| S15 | Audit: Actor filter | SA | 1440 | rows = API | FE sends `actor=<email>`; the API takes `actor_id` (uuid), so the filter is ignored and every actor is listed | FAIL | network log |
| S16 | Audit: Date range | SA | 1440 | rows = API | FE sends `start_date`/`end_date`; the API takes `date_from`/`date_to`; a 2030 start date still returns 25 rows | FAIL | network log |
| S17 | Audit: Workspace filter | SA | 1440 | rows = API | `workspace_id=` applied, 13 rows for Rewalk Co | PASS | - |
| S18 | Audit: Load more | SA | 1440 | cursor paging | `cursor=` sent, 25 → 50 rows | PASS | network log |
| S19 | Audit: row expand | SA | 1440 | details JSON readable | JSON shown; expanding widens the page to 1536 px at a 1440 viewport (Export button and Reason column pushed off screen) | FAIL (low) | sa-audit-expanded-overflow-1440.jpg |
| S20 | Export without a reason | SA | 1440 | blocked | "Download audit-log.csv" disabled at 0 chars; dialog says max 5,000 rows | PASS | - |
| S21 | Export with a reason | SA | 1440 | authenticated fetch, `audit-log.csv`, new `audit.exported` row, list refetched | file name `audit-log.csv`; 94 data rows + header = `details.rows: 94`; new `audit.exported` row on top | PASS | sa-audit-export-excerpt.csv |
| S22 | Export: formula cells escaped | SA | 1440 | `=…` cells prefixed so spreadsheets don't run them | reason `=HYPERLINK(...)` exported as `'=HYPERLINK(...)` | PASS | sa-audit-export-excerpt.csv |
| S23 | Export honours the on-screen filters | SA | 1440 | export uses current filters | export sends the same wrong param names as S15/S16, so actor and date filters are silently dropped from the export too (the audit row records them as null) | FAIL | code + S15/S16 |
| S24 | Flags list | SA | 1440 | cards = GET /super-admin/flags; affected counts | empty list correct; after create, card shows name, key, BETA, description, switch, rollout buttons; "Affects 0 of **0** workspaces" while the API says `total_workspaces: 6` | FAIL | sa-flag-created-1440.jpg |
| S25 | New flag, bad key | SA | 1440 | field error | the key box silently rewrites input (`Bad-Key` → `badkey`) and submits; no field error is ever shown | FAIL (low) | - |
| S26 | New flag, taken key | SA | 1440 | API message, code cleared | 409 "A flag with that key already exists."; code cleared | PASS | - |
| S27 | New flag | SA | 1440 | off at 0% | 201; card off at 0% | PASS | sa-flag-created-1440.jpg |
| S28 | Rollout 10% / turn on | SA | 1440 | impact check before confirm; card updates | `/impact?enabled=…&rollout_pct=10` called; dialog "This affects ~0 workspaces (now 0). Changes are live for real users at once."; PATCH 200; toast | PASS | sa-flag-impact-dialog-1440.jpg |
| S29 | Switch and selected rollout when ON | SA | 1440 | visibly on | the ON switch and the selected 10% button render invisible (AP3), so a Super Admin can't see whether a kill switch is on | FAIL | sa-flag-on-invisible-switch-1440.jpg |
| S30 | Turn off keeps rollout | SA | 1440 | rollout restored | off → card still 10%; API `rollout_pct: 10` | PASS | - |
| S31 | Save with nothing changed | SA | 1440 | NO_CHANGE message | 422 "Send at least one field to change." | PASS | - |
| S32 | Allow-list a workspace | SA | 1440 | "Affects 1", names not ids | search works (`/admin/workspaces?query=Rewalk&limit=5`), name shown; save always 422: FE sends `workspace_ids`, API wants `workspace_allowlist`; the FE also reads `workspace_ids` back, so an existing allow-list would show as empty | FAIL | sa-flag-allowlist-search-1440.jpg |
| S33 | Billing: find workspace, no subscription | SA | 1440 | "Starter, free" | search + select work; "Starter, free"; no invoices; credits total 0 | PASS | sa-billing-starter-free-1440.jpg |
| S34 | Billing: Credit 500 | SA | 1440 | 200, history row, reload | POST 200 and GET reload, then the whole console crashes: "Objects are not valid as a React child (found: object with keys {key, name})"; FE types `subscription.plan` as a string, API (and guide) send `{key, name}`; any workspace with a subscription row crashes this tab | FAIL (blocker) | sa-billing-crash-after-credit-1440.jpg |
| S35 | Billing: Extend trial on non-trial | SA | 1440 | disabled | disabled with tooltip "Only available when workspace is in trialing status" | PASS | sa-billing-starter-free-1440.jpg |
| S36 | Billing: refund, mark done, comp, extend trial, replay, history | SA | 1440/375 | per brief | not reachable after S34 (every override creates a subscription row; refunds also need a paid invoice, which a local stack without Paystack can't produce) | BLOCKED | - |
| S37 | Security tab | SA | 1440/375 | facts only, no toggles | two read-only cards; 0 inputs, switches or buttons | PASS | sa-security-1440.jpg |
| S38 | Super Admin in /admin-portal | SA | 1440 | all tabs; "Super admin" | nav Dashboard, Workspaces, Users, Support, Reports; header "Super admin" | PASS | ap-reports-restored-sa-1440.jpg |
| S39 | Escalated report: Super Admin decides | SA | 1440 | Dismiss/Remove offered; decision closes it | Dismiss + Remove offered; Dismiss 200; Escalated 1→0 | PASS | - |
| S40 | Restore removed content | SA | 1440 | step-up; status Restored | 200; "Restored" chip; audit history | PASS | ap-reports-restored-sa-1440.jpg |
| S41 | Step-up lockout | Admin(support) | 1440 | 429 TOO_MANY_ATTEMPTS: API message, submit disabled | 5×403 then 429; "Too many attempts. Try again in 15 minutes."; submit disabled; still signed in | PASS | ap-stepup-lockout-429-1440.jpg |
| S42 | Staff revoked mid-session | Admin(support) | 1440 | next call lands on /dashboard | Super Admin revoked in a second tab; Admin's next call (`/admin/workspaces`) 404 → /dashboard → /onboarding | PASS | network log |
| S43 | Super Admin at 375 | SA | 375 | every control reachable, no overflow | page width 375 on all six tabs; tables scroll in card; hamburger opens nav; the active item is invisible in the mobile menu (AP3) | PASS (visual FAIL under AP3) | sa-overview-375.jpg, sa-mobile-nav-375.jpg |
