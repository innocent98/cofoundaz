# AI chat and Mock Q&A UI nits

**What shipped:** three small FE fixes from the 2026-12-15 real-model check on stage. Branch `fix/ai-readiness-ui-nits` (PR open, not merged). Evidence: `docs/checklist/ai-readiness-nits-walk.md`.

**Why / how**

| Item | Problem | Fix |
|---|---|---|
| AI action cards | At phone width a pending "Add as task" card squeezed its label into a one-word column (`flex-wrap` + `flex-1` label with zero basis) and the buttons sat on the text | Card is a column: full-width label, Confirm and Dismiss in their own row, at every width. No `sm:` (this project's breakpoints are `md`, `lg`, `xl`) and no viewport breakpoint, because the bubble is narrow even on a wide screen |
| Dashes in copy | Em and en dashes in rendered copy | Composer placeholder, empty-state body, `common.genericError`, analytics period and bucket labels reworded. The analytics empty-value glyph `—` was left (lead's call) |
| One-answer scorecard | Strongest and Weakest showed the same answer twice | `isSingleAnswerCard` (one answer, or same index) shows one "Your answer" card with its model answer |

**What's involved:** `components/ai/chat-message.tsx`, `lib/ai-copy.ts`, `content/strings/common.ts`, `lib/analytics-format.ts`, `analytics-reports/_components/series-chart.tsx`, `lib/readiness-format.ts`, `app/(dashboard)/investor-readiness/qa/page.tsx`, with unit tests beside each.

**Verification:** unit tests for each; live at 320, 375, 768 and 1440 against the local API (item 1) and at 375 and 1440 (item 3, hand-written scorecard because the local worker predates API #276).

**Operate / roll back:** FE only, revert the PR.

**Follow-ups:** decide the empty-value mark for analytics cells; confirm the one-answer card on stage with a real scored session.
