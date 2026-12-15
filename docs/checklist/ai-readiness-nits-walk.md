# AI chat and Investor Readiness nits: live walk (2026-12-15)

Branch `fix/ai-readiness-ui-nits` (base `develop` `6a0d12f`). From the real-model check on stage the same day. Walked in the built-in
browser against the local API on :8000 (API develop) with a throwaway founder (`nits.walk@example.com`, workspace "Nits Rides")
and `next dev` on :3230 proxied to it. All values are test values on localhost.

**What was hand-made (honest list):**
- The local API worker was still on the image from before API #276, so scoring a mock session failed locally with an OpenAI
  `response_format` error. The scored session in the Mock Q&A check was **written into `mock_sessions` by hand** (one answer,
  same field names and 1-based `i` as the captured scorecard in the API's `e2e/_captures/readiness_qa/session_scored_founder.json`).
  The page, the data flow and the render are real; the scorecard content is mine.
- The "Add as task" cards: the local model proposed three real ones; I added a fourth `ai_actions` row (`proposed`) by hand so a
  long label was on screen. Confirm and Dismiss were not clicked (unchanged code).

## Item 1: AI chat action cards (/ai)

Cause: the card was `flex flex-wrap` with the label `min-w-0 flex-1` (flex-basis 0), so the label never wrapped onto its own row and
shrank to one word while the buttons stayed beside it. Fix in `components/ai/chat-message.tsx`: the card is a column; the label is
`w-full`; Confirm and Dismiss sit in their own row below.

First attempt used `sm:flex-row` for wide screens. The live check showed no style applied at 1440: this project defines only `md`,
`lg`, `xl` (`app/globals.css`), there is no `sm:`. Also, the bubble is narrow even at 1440 (side rails), so a viewport breakpoint
would have squeezed the text again. Final: stacked at every width. The unit test asserts no `*:flex-row` on the card.

Measured live on the pending cards (`getBoundingClientRect`), text width vs card width, buttons below the text, no horizontal scroll:

| Viewport | Card | Label width | Buttons below label | Page scrollWidth |
|---|---|---|---|---|
| 320 | 176 | 150 | yes | 320 |
| 375 | 222 | 196 | yes | 375 |
| 768 | 529 | 503 | yes | 768 |
| 1440 | 287 | 261 | yes | 1440 |

Screenshot at 375: `ai-readiness-nits-evidence/ai-action-cards-375.jpg`.

## Item 2: dashes in rendered copy

Searched `app`, `components`, `lib`, `content` for `—` and `–` outside comments and tests.

| Where | Was | Now |
|---|---|---|
| `lib/ai-copy.ts` composer placeholder | `Ask anything — strategy, money, legal, marketing…` | `Ask anything: strategy, money, legal, marketing…` (seen live at 375 and 1440) |
| `lib/ai-copy.ts` empty-state body | `I know your startup — your stage, …` | `I know your startup: your stage, …` |
| `content/strings/common.ts` `genericError` | `Your work is saved — try again in a moment.` | `Your work is saved. Try again in a moment.` (the content test carried a "deliberate exception" for it; removed, the test now covers `common` whole) |
| `lib/analytics-format.ts` `periodLabel` | `15 Oct – 13 Nov 2026` | `15 Oct to 13 Nov 2026` (tests updated) |
| `analytics-reports/_components/series-chart.tsx` bucket label | `15 Oct–21 Oct` | `15 Oct to 21 Oct` |

**Left alone, lead's call:** `lib/analytics-format.ts` `formatValue` returns `—` for a missing value (analytics cells; tests expect it).
It is a placeholder glyph, not prose; replacing it means picking a new empty-cell mark (`-` or "No data"). `lib/validation-format.ts:101`
is a sanitiser that *removes* dashes from model text. Code comments with dashes were left.

## Item 3: Mock Q&A scorecard with one answer

`app/(dashboard)/investor-readiness/qa/page.tsx`: when the scorecard has one answer, or Strongest and Weakest point at the same
answer index (`isSingleAnswerCard` in `lib/readiness-format.ts`), one "Your answer" card is shown (question, answer, feedback, and the
model answer when the API sent one). With two or more different answers nothing changes.

Live (hand-written one-answer scorecard, see above): 1440 shows a single "Your answer" card; at 375 the page has headings
`Your answer`, `Every answer`, no "Strongest answer" or "Weakest answer", the quote appears once, scrollWidth 375.
Screenshot at 1440: `ai-readiness-nits-evidence/qa-single-answer-1440.jpg`.

## Tests

| File | Covers |
|---|---|
| `components/ai/chat-message.test.tsx` | pending card: full-width label, buttons in their own row, stacked at every width |
| `lib/ai-copy.test.ts` | no em or en dash in any exported AI copy; the placeholder text |
| `lib/readiness-format.test.ts` | `isSingleAnswerCard`: one answer, same index, different indexes |
| `app/(dashboard)/investor-readiness/qa/scorecard.test.tsx` | page renders one "Your answer" card for one answer, keeps Strongest and Weakest for two |
| `content/content.test.ts`, `lib/analytics-format.test.ts` | updated for the dash changes |

Local runs were limited to these files and `analytics-reports`, plus `npm run typecheck` and `eslint` on touched folders. CI runs the rest.

## Not verified

- The scorecard with a real scored session (the local worker predates API #276). A one-answer card on stage after deploy would close it.
- Confirm and Dismiss behaviour (code unchanged).
