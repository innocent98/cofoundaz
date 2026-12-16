# SOP: Journal Retros and prompt library screens

## What shipped
Two new Journal tabs on the existing API, **Retros** (PRD 21.5) and **Prompts** (PRD 21.4), and a retro offer line on the
Today tab. Branch `feature/journal-retros-prompts`, PR into FE `develop`. Design (ours, no designer mock):
`docs/superpowers/specs/2026-12-16-journal-retros-prompts-design.md`. Live walk: `docs/checklist/journal-retros-prompts-walk.md`.
No API change.

## Why
The API for retros and the themed prompt library shipped on 2026-10-30 (API #198), but D-JNL-4 held the screens back until a
design existed. On 2026-12-16 Adebayo asked us to design them in the existing Journal style and ship them.

## How
| Area | Change |
|---|---|
| API client | `lib/api/journal.ts`: `getRetroOffers`, `dismissRetroOffer`, `listRetros`, `createRetro`, `updateRetro` (PUT, full replace), `deleteRetro`; all through `journalApiClient`, so the unlock token is sent and a 423 shows the lock screen. Types in `types/journal.ts` (`RetroOffer`, `RetroAnswers`, `JournalRetro`) |
| State | `hooks/useJournalRetros.ts`: loads offers + retros once the founder is unlocked (`enabled`), keeps them in step after create / update / delete / dismiss; a delete re-reads offers because the API offers a recent milestone again. Errors use the server message; `JOURNAL_NOT_CONFIGURED` reads "Journal storage is temporarily unavailable." |
| Retros tab | `app/(dashboard)/journal/retros-tab.tsx`: offer cards (Start retro, Dismiss), inline form with What worked / What didn't / What we'll change (4,000 max, counter past 3,500, Save disabled until one answer has text), past retros newest first with Edit, Delete (inline confirm) and "View on roadmap", empty / loading / error states |
| Prompts tab | `app/(dashboard)/journal/prompts-tab.tsx`: one `GET /prompts/library` call, theme chips All / Decisions / Energy / Team / Wins filter on the client, "Write about this" per prompt |
| Page | `app/(dashboard)/journal/page.tsx`: tabs `Today, All entries, Mood, Reflections, Retros, Prompts, Privacy`; Today shows the newest offer above the prompt card (Start opens Retros with that form open); "Write about this" calls the new `choosePrompt` in `hooks/useJournal.ts`, switches to Today and focuses the editor |
| Touch | Every new control is at least 44 px high below `md` (`min-h-11 md:min-h-0`) |

Decisions and rejected alternatives:
- **Tabs, not separate routes.** The PRD names `/app/journal/retros` and `/prompts`, but tabs inherit the passcode lock, the
  403 screen and the header with no new guard code. Routes would need the lock state shared across pages.
- **"Write about this" writes into today's entry.** The API keeps one entry per founder per day, so a "new entry" would
  overwrite today's. The chosen prompt replaces the Today prompt card (client only); "Another" keeps cycling the library.
- **Client-side theme filter.** The library is 20 static prompts; one call, no request per chip.
- **No milestone picker.** A dismissed (or older than 30 days) milestone has no "start a retro" entry point. Listing done
  milestones would need the roadmap API inside the journal; left as a follow-up.

## What's involved
`lib/api/journal.ts`, `types/journal.ts`, `hooks/useJournal.ts`, `hooks/useJournalRetros.ts`,
`app/(dashboard)/journal/{page,retros-tab,prompts-tab}.tsx`. Tests: `lib/api/journal.test.ts`,
`hooks/useJournalRetros.test.ts`, `app/(dashboard)/journal/{journal-page,retros-prompts}.test.tsx`. API routes used (founder only,
423 when locked): `GET /journal/retros/offers`, `POST /journal/retros/offers/{milestone_id}/dismiss`, `GET|POST /journal/retros`,
`GET|PUT|DELETE /journal/retros/{id}`, `GET /journal/prompts/library`.

## Verification
- Local: `npm run typecheck`, `npm run lint` (0 errors), and the four touched test files (unit + component).
- Live walk on the real UI (`next dev` on :3000) against the shared local API on :8000, founder at 1440 and 375 and the team
  member and mentor denied: **86 of 86 checks pass** (43 per width). Rows, method and what was not walked live are in
  `docs/checklist/journal-retros-prompts-walk.md`; scripts and screenshots in `docs/checklist/journal-retros-prompts-walk-evidence/`.
- The walk found the Journal sub-tab chips under 44 px at 375 (all seven); they now use `min-h-11 md:min-h-0`.

## Operate / roll back
FE only. Revert the PR to remove both tabs; no data or API change is involved.

## Follow-ups
- Start a retro on a milestone whose offer was dismissed or expired (needs done milestones from the roadmap API).
- "View on roadmap" opens `/roadmap`, not the milestone itself (the API gives no anchor).
