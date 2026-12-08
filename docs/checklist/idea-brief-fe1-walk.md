# Idea Clarity FE 1: live walk (2026-12-04)

Branch `feature/idea-brief-fe1`, FE in its own `next dev` on :3211, proxied (`API_PROXY_TARGET`) to a **private scratch
API** on :8011 running cofoundaz-api `develop` **c9283246** (API #261, migration 0111) on its own Postgres + Redis
containers, `LLM_PROVIDER=stub`, file e-mail backend. Why not stage or the shared local stack: the shared local API was down
(restarting it is Adebayo's call), and staging needs his own sign-in; a scratch API let every role be seeded fresh and walked
with no mocks. The staging API does serve `/idea-brief` (401 unauthenticated, not 404), so the same code paths are live there.

How: `idea-brief-fe1-walk-evidence/seed.py` signs up a founder over HTTP, onboards (one-liner + notes, stage `idea`),
invites a **team member**, a **mentor** and an **investor**, and each accepts. `walk.cjs` then drives the real UI with
Playwright, one browser context per role, and reads back through the API where it changes data. A fresh workspace was
seeded before each width, so "before the brief exists" is exercised every run. Test accounts are generated per run and
never committed. Every placeholder text is placeholder data.

Roles: founder + team member (edit), **mentor** (read-only, can open Business Builder), **investor** (read-only, no Business
Builder in the nav: card without a link). The other read-only roles (accountant, legal advisor, business consultant) follow the
same `canEditIdeaBrief` rule and are covered by unit tests, not walked.

Result: **41 of 41 checks pass at 1440 px, 41 of 41 at 375 px.** Touch rows (every button, link, input and select in the
named area is at least 44 px high) are measured at 375 only; at 1440 they record "n/a".

| Area | Check | 1440 | 375 |
|---|---|---|---|
| dashboard | card shows "Idea clarity: N of 6 clear" + areas to clarify | pass | pass |
| dashboard | CTA is "Start your idea brief" before the brief exists, "Open your Idea Brief" after (Start your idea brief) | pass | pass |
| layout | dashboard: no horizontal page scroll | pass | pass |
| touch | dashboard card: controls at least 44px | pass | pass |
| dashboard | CTA opens the Idea Brief tab | pass | pass |
| tab | "Idea Brief" is the first Business Builder tab and is current | pass | pass |
| brief | six areas in order with level badges | pass | pass |
| brief | Problem seeded from onboarding: Rough, "Not checked yet.", "From onboarding" | pass | pass |
| brief | empty area: Missing, the question once as hint, "Not written yet." | pass | pass |
| layout | brief: no horizontal page scroll | pass | pass |
| touch | brief: controls at least 44px | pass | pass |
| edit | Edit Alternatives -> "Phone calls" -> Save: Rough + floor hint + author | pass | pass |
| edit | Cancel discards the draft | pass | pass |
| edit | counter shows 1001 / 1000 and Save is disabled | pass | pass |
| edit | saving a 12+ word Customer: Rough "Not checked yet." (no green in slice A) | pass | pass |
| edit | whitespace-only text clears the area back to Missing | pass | pass |
| assumptions | add two, remove one, set High risk, Save: list shows it | pass | pass |
| touch | assumptions editor: controls at least 44px | pass | pass |
| conflict | 409: text kept, Save blocked, Reload latest, then Save succeeds | pass | pass |
| history | History lists versions newest first with Current badge | pass | pass |
| touch | history drawer: controls at least 44px | pass | pass |
| history | Version 1 preview: onboarding text + level badges | pass | pass |
| history | Restore asks to confirm with the replace warning; Cancel backs out | pass | pass |
| history | Restore writes version 1 back as a NEW version | pass | pass |
| history | Escape and the X both close the drawer | pass | pass |
| validation | banner names the unclear areas, never blocks the hub | pass | pass |
| touch | validation banner: controls at least 44px | pass | pass |
| layout | validation: no horizontal page scroll | pass | pass |
| validation | "Clarify your idea" opens the Idea Brief | pass | pass |
| validation | "Continue to Validation" hides it, and it stays hidden after reload | pass | pass |
| validation | snooze is stored per user + workspace for 7 days (cf_idea_banner_dismissed:<id>:<id>) | pass | pass |
| tm | dashboard card with "Open your Idea Brief" | pass | pass |
| tm | edits an area; author shows the member name, never an e-mail (Edited by A team member, just now) | pass | pass |
| tm | Restore is offered in history | pass | pass |
| tm | Validation banner shows for the team member too | pass | pass |
| mentor | dashboard card shows, with a link (mentor can open Business Builder) | pass | pass |
| mentor | brief reads, "View only" note, no Edit controls | pass | pass |
| mentor | no suggest-mode banner on the Idea Brief tab | pass | pass |
| mentor | history preview works; no Restore button | pass | pass |
| mentor | no author e-mail anywhere on the page | pass | pass |
| investor | dashboard card shows the status without a link | pass | pass |

## Not covered here (honest gaps)
- **Green / Clear areas and `clear_count > 0`:** nothing can mark an area clear until API slice B (coach + Re-check). The
  green style and the "all clear" copy are unit-tested only (`lib/api/idea-brief.test.ts`, `IdeaClarityBanner.test.tsx`).
- **Banner hidden when 4+ areas and the riskiest assumption are clear:** same reason, unit-tested only.
- **Accountant, legal advisor, business consultant:** not walked (same rule as mentor/investor; unit-tested).
- **Stage (stage.cofoundaz.com):** not walked; it needs Adebayo's own sign-in. Walk it there after merge to develop.

Evidence: `idea-brief-fe1-walk-evidence/` (walk logs and JSON per width, the scripts, screenshots: founder brief at 375,
founder after edits at 1440, Validation banner at 1440 + 375, mentor read-only at 1440 + 375).
