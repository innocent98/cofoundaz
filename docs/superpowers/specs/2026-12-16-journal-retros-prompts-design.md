# Journal: Retros and prompt library screens (design)

**Date:** 2026-12-16. **Why:** PRD 21.4 (prompt library by theme) and 21.5 (milestone retros) shipped API-only because no designer
mock existed (D-JNL-4). Adebayo asked on 2026-12-16 to design them ourselves in the existing Journal style and build them.
**Scope:** FE only. The API (`cofoundaz-api/app/api/v1/endpoints/journal.py`, `services/journal/retros.py`, `prompt_library.py`) is
unchanged. Shapes come from `cofoundaz-api/docs/fe-integration-guide-journal.md` §5 and §7.

## Where they live

Two new tabs in the existing Journal sub-nav, after Reflections and before Privacy:

`Today · All entries · Mood · Reflections · Retros · Prompts · Privacy`

Reasons: the PRD gives them their own routes (`/app/journal/prompts`, `/app/journal/retros`), and a tab keeps them inside the one
`/journal` page, so they sit behind the same passcode lock, 403 screen and header for free. The sub-nav already scrolls sideways at
375, so two more chips fit.

## Retros tab

| Part | Behaviour |
|---|---|
| Header | "Retros" (display font) and the subline "Five minutes after a milestone: what worked, what didn't, what you'll change." |
| Offers card | One card per `GET /retros/offers` item, in the soft gold prompt style used by Today's prompt card: the API's prompt text ("Run a 5-minute retro on {milestone}?"), the completion date, **Start retro** and **Dismiss**. Dismiss calls `POST /retros/offers/{id}/dismiss`; the offer goes away for good (the API keeps it gone). |
| Retro form | Opens inline in a white card when Start is pressed: kicker "Retro", the milestone title, three labelled textareas **What worked**, **What didn't**, **What we'll change** (max 4,000 each, counter shown when over 3,500). **Save retro** is disabled until at least one answer has text (the API rule). Cancel closes it. 409 `RETRO_EXISTS` / `MILESTONE_NOT_DONE` and 422 messages show inline under the form, as the API words them. |
| Past retros | Newest first from `GET /retros`. Each card: kicker "Milestone", the milestone title, "Written {date}" (plus "edited" when `updated_at` differs), and the three answers under small uppercase labels; an empty answer reads "Nothing written". **Edit** turns the card into the same form (save = `PUT /retros/{id}`, full replace). **Delete** asks for an inline confirm ("Delete this retro? This cannot be undone.") then `DELETE /retros/{id}`. |
| Milestone link | Each card names its milestone and links "View on roadmap" to `/roadmap`. The API gives no roadmap anchor, so the link opens the roadmap page, not the milestone. |
| Empty | No offers and no retros: "No retros yet. When you complete a roadmap milestone, it shows up here for a five-minute retro." |
| Loading / error | "Loading retros..." card; error banner with Retry, same style as Reflections. `JOURNAL_NOT_CONFIGURED` reads "Journal storage is temporarily unavailable." |

**Today offer line.** When there is at least one offer, Today shows one slim line above the prompt card: "Run a 5-minute retro on
{milestone}?" with **Start** (switches to Retros with that form open) and a Dismiss X (same API call). Only the newest offer shows there.

## Prompts tab

| Part | Behaviour |
|---|---|
| Header | "Prompts" and the subline "Questions to write from, grouped by theme." |
| Theme chips | All, Decisions, Energy, Team, Wins (pill chips, same style as the mood range chips). The client loads the whole library once (`GET /prompts/library`) and filters locally, so switching theme costs no call. |
| Prompt cards | One white card per prompt, grouped under the theme name: the question and **Write about this**. |
| Write about this | Sets that question as Today's prompt card, switches to the Today tab and focuses the editor. One entry per day (API rule), so this writes into today's entry, it does not create a second one. |
| Loading / error / empty | Same card styles as Reflections; empty reads "No prompts to show." |

The Today "Another" behaviour is unchanged: it still cycles the same library on the client.

## Lock, roles, widths

- **Passcode lock.** Both tabs render only in the unlocked view. Their calls go through `journalApiClient`, so a 423 drops the token and
  shows the lock screen, exactly like the other tabs. After unlocking, the tabs reload.
- **Roles.** The API is founder-only (403 `FORBIDDEN` for every other role). Non-founders never see the page (RouteGuard no-access, then
  the existing "Private Journal" 403 screen). Nothing new is shown to them.
- **Widths.** Single column at both 1440 (inside the existing `max-w-4xl`) and 375; the three retro textareas stack; the offer card's
  buttons wrap under the text at 375.
- **Copy.** No em or en dashes in rendered text.

## Not done, by decision

- A milestone whose offer was dismissed (or older than 30 days) has no "start a retro" entry point in the UI. The API would accept one,
  but listing done milestones needs the roadmap API in this page; left as a follow-up for the lead to call.
- The prompt library is static on the server (20 prompts); no favourites, no custom prompts.
