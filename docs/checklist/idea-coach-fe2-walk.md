# Idea Clarity FE 2: live walk (2026-12-07)

Branch `feature/idea-coach-fe-2`, FE in its own `next dev` on :3212, proxied (`API_PROXY_TARGET`) to a **private scratch
API** on :8012 running cofoundaz-api `develop` **ebb00e4f** (API #264, migration 0114) with its own worker, Postgres and
Redis containers, `LLM_PROVIDER=stub`, file e-mail backend. The shared local API was not used (restarting it is Adebayo's
call); the scratch stack let every role be seeded fresh and walked with no mocks. All removed after the walk.

How: `idea-coach-fe2-walk-evidence/seed.py` signs up and onboards (stage `idea`) **workspace A** (founder + team member +
mentor, all accepted), **founder B** (every onboarding step saved, not finished: the UI finishes it) and **founder C**.
`walk.cjs` drives the real UI with Playwright, one browser context per role, and reads back through the API where it changes
data. A fresh seed before each width. Accounts are generated per run and never committed; all text is placeholder.

**FAKED, as in the API's own e2e:** the stub model cannot grade an area `clear`, so `grade.py` writes five areas with `clear`
grades straight into the scratch DB; the founder's **real UI save** of the riskiest assumption is then the write that clears
the brief. Everything after that (the question, the notification, accept / dismiss / 409) ran live. The coach's replies are
the stub's fixed turn (`[stub-llm]`), so the walk proves the screens and the contract, not coaching quality.

Roles: founder + team member (write), **mentor** (read-only). The other read-only roles (accountant, legal advisor, business
consultant, investor) follow the same `canEditIdeaBrief` rule and the API's `can_answer`, covered by unit tests, not walked.

Result: **39 of 39 checks pass at 1440 px, 39 of 39 at 375 px.** Touch rows (every button, link, input and textarea in the
page content is at least 44 px high) are measured at 375 only. The first 375 run found the chat reply's Copy / thumbs /
Regenerate buttons under 44 px (the shared `ChatMessage`); fixed in this PR, then both widths were re-run on fresh seeds.

| Area | Check | 1440 | 375 |
|---|---|---|---|
| brief | "Start with the coach" link, Re-check and the three push buttons are shown to the founder | pass | pass |
| layout | brief: no horizontal page scroll | pass | pass |
| touch | brief: controls at least 44px | n/a | pass |
| re-check | Re-check: shows the job outcome (stub grades) | pass (Checked. Levels and hints are up to date.) | pass (Checked. Levels and hints are up to date.) |
| mission | Today's Mission shows the Idea Coach nudge with a focus link | pass (/business-builder/idea-brief/coach?focus=customer) | pass (/business-builder/idea-brief/coach?focus=customer) |
| mission | the nudge opens the coach with that area chip preselected | pass (customer) | pass (customer) |
| coach | opens with the fixed opener (no AI wait) and the free-allowance note | pass | pass |
| coach | split view: side by side at 1440 / Chat-Brief toggle at 375 | pass | pass |
| layout | coach: no horizontal page scroll | pass | pass |
| touch | coach: controls at least 44px | n/a | pass |
| coach | chip "Customer" + Send: reply arrives, the chip clears, the brief re-reads and marks the written area Updated | pass (Customer) | pass (Customer) |
| coach | Cancel while the coach replies (or the stub finished first) | pass (clicked Cancel) | pass (clicked Cancel) |
| coach | thumbs up on the latest reply | pass | pass |
| suggestion | founder edits Customer, next coach turn arrives as "Coach suggests" | pass | pass |
| suggestion | Dismiss keeps the founder's text | pass | pass |
| suggestion | Accept asks first ("Keep mine" backs out), then "Replace my text" takes the coach's wording | pass | pass |
| history | History opens from the coach view and closes | pass | pass |
| coach | "Idea Brief" back link returns to the tab; the button now reads "Continue with the coach" | pass | pass |
| push | Send to Lean Canvas: dry-run preview lists the items, Add sends, success links to the canvas | pass (Add 2 items) | pass (Add 2 items) |
| push | Send to Lean Canvas again: "Everything ... already on your Lean Canvas", no Add button; Close | pass | pass |
| push | Send to Business Model Canvas: Cancel closes without writing, then Add works | pass (versions before Add: 0) | pass (versions before Add: 0) |
| push | brief changed under an open dialog: Add gets 409, the dialog says so and shows the updated list | pass | pass |
| validation | Add to Validation: tick list → Preview → Add; "Open assumptions" shows it | pass (1 tick boxes) | pass (1 tick boxes) |
| validation | Add to Validation again: "These are already in Validation."; Cancel | pass | pass |
| stage | the founder's save that clears the brief raises "Move to the Validation stage?" | pass | pass |
| team member | sees the stage question with "Your founder can move the stage." and no buttons | pass | pass |
| team member | push buttons, Re-check and "Start with the coach" are shown (team members write) | pass | pass |
| team member | gets their own coach conversation and can send a message | pass | pass |
| notification | "Your idea brief is clear. Ready to test it?" reaches the team member and opens the Idea Brief | pass | pass |
| stage | founder: Yes moves the stage and offers the template; "Add to roadmap" applies it; Done closes | pass (stage now validation, template applied) | pass (stage now validation, template applied) |
| mentor | brief: no coach link, Re-check or push buttons; "View only" | pass | pass |
| mentor | coach URL: "for founders and team members", the brief only, no chat | pass | pass |
| layout | mentor coach URL: no horizontal page scroll | pass | pass |
| offer | finishing onboarding with "Do it later" lands on the coach offer (stage idea) | pass | pass |
| touch | offer: controls at least 44px | n/a | pass |
| offer | "Skip to my dashboard" goes to the dashboard | pass | pass |
| offer | "Start with the coach" opens the coach with the opener | pass | pass |
| stage | 409 STAGE_ALREADY_CHANGED (stage changed in Settings first): "nothing to move"; Close | pass | pass |
| stage | "Not now" closes the question for good | pass | pass |

Not walked live (unit-tested with captured bodies instead): a coach suggestion seen by a read-only role (no Accept /
Dismiss), the Re-check 409 / 429 copy, `CANVAS_VERSION_CONFLICT` on a push (a race the walk cannot time), the "Not now" /
409 stage answers by the team member (403, buttons hidden). Screenshots: `shot-*.png`; raw results: `walk-*.json`, `walk-*.log`.
