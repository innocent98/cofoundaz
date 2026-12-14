# SOP: Idea Clarity FE 2 (Idea Coach, onboarding offer, pushes, stage question, mission nudge)

## What shipped
The Idea Coach split view, the post-onboarding coach offer, confirm-first "Send to canvas / Add to Validation" pushes,
the "Move to the Validation stage?" question, coach suggestions + Re-check on the brief, and the mission-nudge and
notification deep links. Branch `feature/idea-coach-fe-2`, PR to `develop` (see the PR; not merged). Builds on FE 1
(FE #282) against API B (#263) and API C (#264).

## Why
Real users (2026-12-02) said the AI jumps ahead and nothing helps an unclear founder get clear first. API B/C added the
coach, suggestions, re-check, pushes and the stage question; FE 2 puts them on screen (spec
`docs/superpowers/specs/2026-12-02-idea-clarity-design.md`, decisions D-IDEA-1..8).

## How
| Area | Change |
|---|---|
| Route | `app/(dashboard)/business-builder/idea-brief/coach/page.tsx` (Suspense for `useSearchParams`) → `components/idea-brief/idea-coach-view.tsx`. Lives under the "Idea Brief" tab (the layout marks it current; no suggest banner) |
| Split view | Chat left, the brief (`IdeaBriefView compact`) right at `lg`; below `lg` a Chat / Brief tab toggle, with a dot on Brief when a reply changed it. Read-only roles get "The Idea Coach is for founders and team members" and the brief only; the coach endpoint is never called for them |
| Chat | `hooks/useIdeaCoach.ts`: `POST /idea-brief/coach` (201 new with opener / 200 resume), then the AI chat endpoints unchanged: post (202), poll the conversation (1.5 s, 90 s cap, constants shared with `useAICoFounder`), Cancel, Regenerate, thumbs. Rendered with the shared `ChatMessage`. A refused send keeps the draft and shows the API's message (e.g. the 422 `focus` field error) |
| Chips | "Talk about:" six area chips; the pressed chip adds `focus` to the NEXT message only (`postMessage(id, content, focus)`, sent only when set), then clears. `?focus=` preselects one |
| Live brief | After every reply that leaves `generating`, the brief is re-read (`refreshKey`). Areas whose text changed get an "Updated" mark (compared with the previous load, guide §13); coach-written areas say "Written by the Idea Coach"; "Edited since last check" when `edited_since_check` and the area has text |
| Suggestions | `AreaCard` shows "Coach suggests" with the **suggested** text's level (trap §14). Accept confirms when the area has text ("Replace my text" / "Keep mine"), Dismiss doesn't. A 404 (answered elsewhere) reloads and says so at view level. Read-only roles see the suggestion, no buttons |
| Re-check | "Re-check my brief" (F + TM): `POST /idea-brief/recheck` → `waitForJob` (`lib/api/bb-jobs.ts`, 2 s) → re-read on `ready`. Copy for `nothing_to_check`, `over_budget` / 429, 409 `RECHECK_IN_PROGRESS` (API message), failure |
| Coach link | Brief header "Start with the coach" / "Continue with the coach" (`coach_conversation_id`), F + TM only |
| Offer | D-IDEA-1 in `app/(auth)/onboarding/page.tsx`: on "Do it later" (dashboard), `shouldOfferIdeaCoach(stage, one-liner)` (stage idea/validation, or < 12 words) routes to `/coach?from=onboarding`: "Get your idea clear first (about 10 min)" with Start / Skip to my dashboard. Nothing is created until Start. "Start assessment" still goes to the assessment |
| Pushes | `components/idea-brief/push-dialogs.tsx`, opened from "Use your brief" (F + TM). Canvas: dry run with the brief `version` on open, list by block, "Add N items" sends the **same** `version`; success links to the canvas. Validation: tick candidates (+ "My riskiest assumption" when that area has text), Preview (dry run), Add; `skipped` listed |
| Push errors | 409 `BRIEF_VERSION_CONFLICT` → re-read the brief, re-run the dry run, "Your idea brief changed, here is the updated list." 409 `NOTHING_NEW_TO_PUSH` / `ASSUMPTIONS_ALREADY_ADDED` → info, no Add button. 409 `CANVAS_VERSION_CONFLICT` → "being edited at the same moment" + Try again. 422 → field message. The dry run's `canvas` (null when never opened) is never read |
| Stage | `components/idea-brief/stage-prompt.tsx` while `stage_suggestion.status === "pending"`. `can_answer` → "Yes, move to Validation" / "Not now" (+ "We ask once… Settings"); else "Your founder can move the stage." Yes lists `roadmap_offer.templates` with "Add to roadmap" (`POST /roadmap/templates/{id}/apply`, only on click). 409 `STAGE_ALREADY_CHANGED` and 404 show a closing line; Close/Done re-reads the brief |
| Nudge | Mission task `action: {type: "idea_coach", focus}` → `missionActionHref` → "Open the Idea Coach" link on the Mission page card and the dashboard mission card (hidden when done or read-only) |
| Notification | `idea_brief.all_clear` → `/business-builder/idea-brief` (`notificationHref`); `module: business` already had an icon |
| Touch | All new controls `min-h-11 md:min-h-0`. The shared `ChatMessage` Copy / thumbs / Regenerate / Retry buttons were under 44 px at 375 (found by the walk); now 44 px below `md`, which also fixes the AI Co-Founder chat |

Decisions taken here (FE-level, not product calls):
- **The nudge's `focus` preselects the chip; it does not auto-send a message.** The guide says "send the first message with
  that focus"; sending words the founder didn't type would spend AI tokens on their behalf. Their first message carries it.
- **Offer only on "Do it later".** A founder who picks "Start assessment" goes to the assessment; they meet the coach via the
  dashboard card / Idea Brief tab (D-IDEA-1 lists those as the other entry points).
- **Push buttons also show in the coach view's brief panel** (same `IdeaBriefView`), so a founder can send right after coaching.

## What's involved
- New: `components/idea-brief/{idea-coach-view,push-dialogs,stage-prompt}.tsx`, `hooks/useIdeaCoach.ts`,
  `app/(dashboard)/business-builder/idea-brief/coach/page.tsx`.
- Changed: `lib/api/idea-brief.ts` (types for slices B/C; `startCoach`, `answerSuggestion`, `recheck`, `pushCanvas`,
  `pushAssumptions`, `answerStage`; `ideaCoachHref`, `missionActionHref`, `shouldOfferIdeaCoach`; error-code constants),
  `lib/api/aiChat.ts` (`postMessage` optional `focus`), `components/idea-brief/{idea-brief-view,area-card}.tsx`,
  `components/ai/chat-message.tsx` (touch size), `app/(auth)/onboarding/page.tsx`, `app/(dashboard)/business-builder/layout.tsx`,
  `hooks/{useMissionApi,useDashboardApi,useNotifications}.ts`, `types/dashboard.ts`,
  `components/{mission/mission-task-card,dashboard/mission-card}.tsx`.
- Fixtures: `lib/api/__fixtures__/idea-coach/` and `idea-brief-c/`, copied verbatim from cofoundaz-api develop
  `e2e/_captures/idea_coach/` and `idea_brief_c/` (ebb00e4f).
- No API, env or config change.

## Verification
- Unit (vitest, mocks are the captured bodies, routed by method + path via `components/idea-brief/test-api.ts`):
  `idea-coach-view.test.tsx` (6), `idea-brief-fe2.test.tsx` (18), `lib/api/idea-brief-fe2.test.ts` (5); FE 1's
  `idea-brief-view.test.tsx` still green. One body is **not** a capture: 409 `STAGE_ALREADY_CHANGED` (API unit-tested
  only); its code and message come from the guide §18 and it is labelled in the test.
- Touched-area suites: mission, dashboard, notifications, aiChat, useAICoFounder, onboarding, `components/ai/` (all green).
  `tsc --noEmit` and eslint clean. Full suite / e2e left to CI.
- Live walk (`docs/checklist/idea-coach-fe2-walk.md`): **39/39 at 1440 and 39/39 at 375**, founder + team member + mentor
  (+ two more founders for the offer, Not now and 409), scratch API at develop ebb00e4f with the stub model. Grades to reach
  "clear" were FAKED in the DB exactly as the API's e2e does; the clearing save was a real UI save.

## Operate / roll back
FE only. Revert the PR to roll back; the API endpoints stay and are harmless without the UI. The offer is a route change
after onboarding, so a revert simply sends those founders to the dashboard again.

## Follow-ups
- Coaching quality with a real model is still unverified (stub only); the plan's 3-founder dogfood and the final 7-role
  re-walk on merged develop remain.
- FE 1 leftovers not in this scope: dashboard card "see once", chat "Your idea brief" source chip link, an "Idea" chip in AI History (`topic=idea`).
- The chat header reads "Idea Coach via Co-Founder" (the shared `agentLabel`); a coach-specific label would read better.
- Mission nudge exists only once a brief exists for the day's mission (API rule); a founder whose mission was built before
  their first brief read sees it the next day.

## Follow-up: push preview warns about Rough areas (2026-12-08)

- **Why:** the real-model check on stage (2026-12-08) showed the Lean Canvas preview would send a Rough Customer area ("Everyone who needs money.") with no warning. Adebayo: "Yes, add it".
- **How:** `components/idea-brief/push-dialogs.tsx` maps each previewed canvas block back to its brief area (`BLOCK_AREA`, mirroring the API's `CANVAS_MAP` in `app/services/idea_brief/push.py`) and reads the level from the brief's `clarity` (refreshed on a `BRIEF_VERSION_CONFLICT`). Any Rough area gets a warning naming it, plus a "Still rough" tag on its block. The founder can still add it: this is a nudge, not a block (D-IDEA-5 keeps pushes the founder's call).
- **Verification:** `idea-brief-fe2.test.tsx` — no warning on the captured all-Clear brief; warning + one tag + push still works when `customer` is Rough (fixture derived from the capture, only `clarity` changed); copy joins several areas; Solution feeding two Lean blocks is named once. Typecheck and lint clean.
- **Not covered:** the Validation (assumptions) push has no area-level warning; its riskiest-assumption source already shows its own level on the brief.
