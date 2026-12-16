# Journal Retros + Prompts: live walk

**Verdict: 86 of 86 checks pass, 0 fail** (43 at 1440, 43 at 375). Founder walked every new control; team member and mentor denied.

**Date:** 2026-12-16. **Code under test:** this branch `feature/journal-retros-prompts` (based on FE develop `f37c48a`) running as `next dev`
on :3000, proxied to the shared local API on :8000. That API serves the API main checkout at `29ce785d`, an ancestor of API develop
`7bccb355` with **no difference** in `app/api/v1/endpoints/journal.py`, `app/services/journal/`, `app/schemas/journal.py` or
`app/services/auth/`. The stack was not started, stopped, migrated or restarted.

**Why :3000:** the shared API's refresh CSRF guard accepts only `http://localhost:3000` as a local origin (`CSRF_REJECTED` for :3001
and up, probed with curl), so a full page load on any other port signs the user out.

**Accounts and data:** `seed.py` (this folder) signs up a placeholder founder, team member and mentor (`delivered+jrwalk-...@resend.dev`,
verification tokens read from the API's console mail log), completes onboarding and applies a roadmap template. `walk.cjs` then
completes two fresh milestones **through the roadmap API** (`POST /roadmap/milestones` + `PATCH status=done`) at the start of each run, so
every run has two retro offers. `walk-accounts.json` (passwords) stays outside the repo.

**Method:** a scripted real browser (Playwright, Chromium headless shell) clicks and types into every control and compares with the raw API
(the page's own responses, and `GET`s with the same account's token). Each width runs on fresh offers. Screenshots `shot-*.png` were read
by eye. Raw results: `walk-1440.json`, `walk-375.json`, logs `walk-*.log`. Every row below is from the final run of both widths (earlier
runs failed on script selectors, not the page; they are not counted).

## Findings fixed during the walk
- The Journal sub-tab chips (existing five plus the new two) were under 44 px at 375. Now `min-h-11 md:min-h-0`.
- "View on roadmap" centred at 375; now left-aligned (`self-start`).

## NOT verified live (labelled)
- **Loading and error states** of both tabs, and `JOURNAL_NOT_CONFIGURED`: unit-tested only (the local API cannot be made to fail on demand).
- **4,000-character limit counter** (shows past 3,500): unit-level behaviour, not typed live.
- **Offer older than 30 days** dropping out: needs a long timer; API-side, unit-tested in the API.
- **Other denied roles** (business consultant, accountant, investor, legal advisor): not seeded here. The API role matrix is unit-tested
  in the API (`tests/api/test_journal_access.py`) and the page is unchanged for them (RouteGuard no-access, then the 403 screen).
- The shared header controls (sidebar toggle, bell) are under 44 px at 375; page chrome outside this change, not counted.

## Rows

| Control | 1440 | 375 | Evidence / note |
|---|---|---|---|
| setup: two milestones completed via PATCH status=done appear as offers (newest first) | ✅ | ✅ | Walk 1440-qxga pricing test / Walk 1440-qxga interviews |
| tabs: seven tabs in order with Retros and Prompts before Privacy | ✅ | ✅ |  |
| today: offer line shows the newest offer with Start retro and Dismiss | ✅ | ✅ |  |
| today: Start retro opens the Retros tab with that milestone form open | ✅ | ✅ |  |
| retro form: Save retro is disabled with no answer | ✅ | ✅ |  |
| retro form: three labelled fields: What worked, What didn't, What we'll change | ✅ | ✅ |  |
| retro form: Cancel closes the form and the offer card returns | ✅ | ✅ |  |
| retro form: Save retro posts the three answers (201) and the past-retro card shows them | ✅ | ✅ |  |
| retro form: the saved retro is in GET /retros with the same text and its offer is gone (API) | ✅ | ✅ |  |
| past retro: Edit opens the form prefilled; Cancel keeps the card unchanged | ✅ | ✅ |  |
| past retro: Edit + Save changes sends PUT (200), clears an answer, card shows "Nothing written" and "edited" | ✅ | ✅ |  |
| past retro: View on roadmap links to /roadmap | ✅ | ✅ |  |
| past retro: Delete asks first; Keep it keeps the retro (no DELETE sent) | ✅ | ✅ |  |
| layout: Retros tab: no horizontal page scroll | ✅ | ✅ |  |
| touch: Retros tab: buttons and links at least 44px tall at 375 | ✅ | ✅ | n/a at desktop |
| copy: Retros tab: no em or en dashes | ✅ | ✅ |  |
| past retro: Delete retro sends DELETE (200), card goes, API 404, and the milestone is offered again | ✅ | ✅ |  |
| retro form: 409 RETRO_EXISTS shows the API message inline (retro written elsewhere while the form was open) | ✅ | ✅ |  |
| retros: reload: the retro written elsewhere is listed, its offer is gone | ✅ | ✅ |  |
| retros: Dismiss on an offer sends POST dismiss (200), it goes and stays gone after reload | ✅ | ✅ |  |
| prompts: Prompts tab: 20 prompts in four groups Decisions, Energy, Team, Wins (GET /prompts/library) | ✅ | ✅ |  |
| prompts: chip Decisions shows only its 5 prompts, no new request | ✅ | ✅ |  |
| prompts: chip Energy shows only its 5 prompts, no new request | ✅ | ✅ |  |
| prompts: chip Team shows only its 5 prompts, no new request | ✅ | ✅ |  |
| prompts: chip Wins shows only its 5 prompts, no new request | ✅ | ✅ |  |
| prompts: chip All shows all 20 again | ✅ | ✅ |  |
| layout: Prompts tab: no horizontal page scroll | ✅ | ✅ |  |
| touch: Prompts tab: buttons at least 44px tall at 375 | ✅ | ✅ | n/a at desktop |
| copy: Prompts tab: no em or en dashes | ✅ | ✅ |  |
| prompts: Write about this: switches to Today, shows that prompt, focuses the editor | ✅ | ✅ |  |
| prompts: Another still cycles after a chosen prompt | ✅ | ✅ |  |
| lock: with a passcode set, Retros and Prompts API calls answer 423 without a token | ✅ | ✅ |  |
| lock: reload shows the lock screen, no Retros or Prompts tab visible | ✅ | ✅ |  |
| lock: unlock, then Retros loads with the token (200) | ✅ | ✅ |  |
| lock: Lock journal from the Retros tab returns to the lock screen | ✅ | ✅ |  |
| lock: unlock again: Prompts tab loads (library 200 with token) | ✅ | ✅ |  |
| cleanup: passcode removed after the lock rows (DELETE /passcode 200) | ✅ | ✅ | 200 |
| retros: empty state: with no offers and no retros the tab says "No retros yet..." | ✅ | ✅ |  |
| today: Today shows no offer line when there are no offers | ✅ | ✅ |  |
| denied team_member: API: GET /retros, /retros/offers, /prompts/library and POST /retros answer 403 | ✅ | ✅ |  |
| denied team_member: UI: /journal by URL shows no Retros or Prompts tab and no retro text | ✅ | ✅ |  |
| denied mentor: API: GET /retros, /retros/offers, /prompts/library and POST /retros answer 403 | ✅ | ✅ |  |
| denied mentor: UI: /journal by URL shows no Retros or Prompts tab and no retro text | ✅ | ✅ |  |
