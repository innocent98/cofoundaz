# SOP: Idea Clarity FE 1 (Idea Brief tab, dashboard card, Validation banner)

## What shipped
FE slice 1 of Idea Clarity, against API slice A (API #261, develop `c9283246`). Branch `feature/idea-brief-fe1`, PR into
`develop` (FE repo). Contract: `cofoundaz-api/docs/fe-integration-guide-idea-brief.md`, live captures copied verbatim into
`lib/api/__fixtures__/idea-brief/`. Design: `docs/superpowers/specs/2026-12-02-idea-clarity-design.md`; decisions
D-IDEA-1..8 (accepted 2026-12-03) and lead default L6 in `docs/checklist/idea-clarity-plan.md`.

## Why
Early testers said the AI jumps ahead instead of helping them get their idea clear. API A stores a living Idea Brief per
workspace (six areas, Missing / Rough / Clear, versions). FE 1 makes it visible and editable where founders already are:
Business Builder, the dashboard and the Validation Hub. The coach chat is FE 2 (after API B).

## How
| Area | Change |
|---|---|
| API client | `lib/api/idea-brief.ts`: types from the captures; `ideaBriefApi` get / patch / listVersions / getVersion / restore; helpers `levelFromClarity` (versions have no per-area level, guide §7), `parseIdeaClarity` (defensive, null on absent / `{error:true}`), `ideaBannerNeeded` (L6), `unclearKeys`, `canEditIdeaBrief` (founder + team member; D-IDEA-2) |
| Tab | `app/(dashboard)/business-builder/idea-brief/page.tsx` → `components/idea-brief/idea-brief-view.tsx`. First tab in `business-builder/layout.tsx`. Headline "Idea clarity: N of 6 clear", six-segment bar, six `AreaCard`s in API order, `AssumptionsCard`, `IdeaHistoryPanel` |
| Edit | Per-area inline edit (Edit → textarea with `N / 1000` counter → Save / Cancel). PATCH sends `version` + only that area. Assumptions: up to 5 rows, statement (200 chars) + risk; Save replaces the whole list; blank rows are dropped before sending. 422 shows the server's field message |
| 409 | `BRIEF_VERSION_CONFLICT`: an alert with the API copy, the user's typed text stays in the editor, every Save is disabled until **Reload latest**, which re-GETs the brief and keeps the editors open with their text ("check your text, then save again"). Text is never dropped (guide §6) |
| History | Drawer lists versions newest first (Current badge, "Edited / Restored by {name}", "N of 6 clear"); preview shows area texts with badges from the version's `clarity` and its assumptions. Restore (founder + TM only) asks to confirm with the guide's replace warning and sends the brief's CURRENT version; a 409 offers "Reload the latest version" |
| Roles | Read-only roles see the brief, "View only…", no Edit or Restore. The Business Builder "suggest mode" banner is hidden on this tab: consultants only read the brief (no suggest flow, D-IDEA-2 (c) later) |
| Dashboard | `components/dashboard/idea-clarity-card.tsx` from `data.idea_clarity` (mapped in `hooks/useDashboardApi.ts` → `ideaClarity`). "Start your idea brief" while `has_brief` is false, else "Open your Idea Brief". Roles that cannot open Business Builder (accountant, legal advisor, investor) see the status without a link |
| Validation | `components/validation/IdeaClarityBanner.tsx` on the Validation overview from `overview.idea_clarity` (`lib/api/validation.ts`). L6: shown while `clear_count < 4` or `riskiest_assumption` is not clear; names the unclear areas; "Clarify your idea" opens the brief; "Continue to Validation" snoozes it for 7 days in localStorage, key per user + workspace (`lib/idea-banner.ts`). Never blocks the hub |
| Touch | Every new control is at least 44 px high below `md` (`min-h-11 md:min-h-0`) |

Decisions and rejected alternatives:
- **Per-area save, not one form for the whole brief.** Smaller PATCHes, fewer 409s when two people work on different
  areas, and a conflict loses at most one area's draft context. The API allows a whole-form PATCH; not needed here.
- **Reload keeps editors open** rather than merging: the user sees the latest saved brief around their draft and decides.
- **No Re-check button and no "Edited since last check" label yet:** they need API B (guide §2.1). The page says areas turn
  green once checked, and never tells users they did something wrong (guide §6).
- **Banner on the Validation overview only**, where the hub's `idea_clarity` is fetched; the sub-pages are not nagged.
- **Dashboard card is not dismissable** in FE 1; the "see it once" behaviour for existing workspaces (D-IDEA-1) belongs with
  the onboarding offer in FE 2.
- The empty-area body says "Not written yet." because the hint already carries the question (no duplicate text).

## What's involved
- New: `lib/api/idea-brief.ts`, `lib/idea-banner.ts`, `components/idea-brief/{clarity,area-card,assumptions-card,history-panel,idea-brief-view}.tsx`,
  `components/dashboard/idea-clarity-card.tsx`, `components/validation/IdeaClarityBanner.tsx`,
  `app/(dashboard)/business-builder/idea-brief/page.tsx`, fixtures `lib/api/__fixtures__/idea-brief/*.json` (17 captures).
- Changed: `app/(dashboard)/business-builder/layout.tsx` (first tab, suggest banner hidden on the tab),
  `app/(dashboard)/dashboard/page.tsx` (card under the calibration banner), `app/(dashboard)/validation/page.tsx` (banner),
  `hooks/useDashboardApi.ts` + `types/dashboard.ts` + `lib/api/dashboard.ts` (`ideaClarity`), `lib/api/validation.ts` (`idea_clarity`).
- No API, env or config change.

## Verification
- Unit (vitest, all on the captured bodies): `lib/api/idea-brief.test.ts`, `lib/idea-banner.test.ts`,
  `components/idea-brief/idea-brief-view.test.tsx` (seed render, founder PATCH body, 409 keep-text + reload, 422 message,
  counter, mentor read-only, restore sends current version), `components/validation/IdeaClarityBanner.test.tsx` (banner +
  dashboard card). Existing `lib/api/dashboard.test.ts` and `hooks/useDashboardApi.test.ts` still pass.
- Local gates: `npm run typecheck`, `npm run lint` on the touched files, the design-token pre-commit hook.
- Live walk: `docs/checklist/idea-brief-fe1-walk.md`, 41/41 at 1440 and 41/41 at 375 (founder, team member, mentor,
  investor) against API develop `c9283246` on a scratch stack.

## Operate / roll back
FE only; ships with the next develop deploy to stage. Needs API #261 (already on staging: `/idea-brief` answers 401, not
404). Roll back by reverting the PR; the API keeps working without it. The banner snooze lives in each browser's
localStorage (`cf_idea_banner_dismissed:{user}:{workspace}`); clearing it shows the banner again.

## Follow-ups
- FE 2 (after API B + C): coach split view, Re-check, "Edited since last check", Accept / Dismiss suggestions, push buttons,
  stage prompt, post-onboarding offer, dashboard card "see once".
- Link the chat's "Your idea brief" source chip to `/business-builder/idea-brief` (guide §2.5); not in this slice's scope.
- Walk on stage after merge (needs Adebayo's sign-in), and the 7-role click-every-control re-walk on merged develop.
