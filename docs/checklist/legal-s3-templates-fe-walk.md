# Legal slice 3 FE L3-2 (Templates): every-control walk

**Result: 52 / 52 checks pass** (26 at 1440, 26 at 375), 2026-12-16, on branch `feature/legal-s3-templates-fe`
(FE `next dev` on :3000, the shared local API on :8000 at API develop `aafed796`, migration `0115`).

| Role | Checks (both widths) |
|---|---|
| F founder | 36 / 36 |
| TM team member | 6 / 6 |
| LA legal advisor (read-only catalogue) | 8 / 8 |
| M mentor (denied role) | 2 / 2 |

Accounts and fixtures come from `legal-s3-review-fe-walk-evidence/seed.py` (placeholder accounts; credentials stay in a
scratch `walk-accounts.json`). The walk reads `GET /legal/templates` first and checks the page against it, so it holds
whatever catalogue the API returns.

**What the API returned here.** The local API serves the production catalogue: 3 groups (NDAs, Employment &
Contractors, Fundraising), 3 templates, all `review_status: draft`, because `LEGAL_DRAFT_TEMPLATES_VISIBLE` is off on
the shared local stack (the brief says not to restart it). The nine-template, five-group catalogue that staging shows
with the flag on was not walked live; the page renders groups and cards only from the response, and the unit tests
cover several groups and a reviewed template (no chip).

**Generate** was walked end to end once per width: the One-way NDA form, prefilled values and their source chips
("Today", "Default"), the in-form refusal of an empty required field (no contract created), Cancel, then Generate
draft, which created a `source: template` contract and opened it in Contract review with its review finished.
D-LEG-21: "More legal drafts in Documents" opens `/documents/templates`, which lists the same template.

**Not exercised live:** generate over the AI allowance (`skipped_budget`; would spend the shared allowance) and a
template removed mid-session (404); both unit-tested.

**How to re-run.** Seed as in the L3-1 walk, then `WALK_DIR=<scratch> PW_PATH=<worktree>/node_modules/playwright node
walk.cjs 1440` and `... 375`. Evidence: `walk-*.log`, `walk-*.json`, screenshots.

**Every check**

| Role | Check | 1440 | 375 |
|---|---|---|---|
| F | Legal tab row has Templates right after Formation and it opens the gallery | PASS | PASS |
| F | groups render in API order (NDAs, Employment & Contractors, Fundraising) | PASS | PASS |
| F | group notes shown where the API gives one (Fundraising note) | PASS | PASS |
| F | every template card shows its name, one-liner and jurisdiction tags (3) | PASS | PASS |
| F | D-LEG-20 draft chip on exactly the templates whose review_status is not reviewed | PASS | PASS |
| F | catalogue disclaimer shown verbatim | PASS | PASS |
| F | one Use template button per template | PASS | PASS |
| F | gallery: no dashes, never "safe to sign", no horizontal scroll | PASS | PASS |
| F | gallery: 44px touch targets at 375 | PASS | PASS |
| F | Use template opens the drawer titled "One-way NDA" with one input per API field (6) | PASS | PASS |
| F | prefilled values match the API and show where they came from | PASS | PASS |
| F | drawer shows the draft chip and the template disclaimer | PASS | PASS |
| F | editing "Disclosing party" drops its source chip | PASS | PASS |
| F | an empty required field is refused in the form ("Fill in Disclosing party.") and nothing is created | PASS | PASS |
| F | drawer: no dashes; 44px targets at 375 | PASS | PASS |
| F | Cancel closes the drawer without creating anything | PASS | PASS |
| F | Generate draft creates the draft, toasts, and opens it in Contract review with its review | PASS | PASS |
| F | "More legal drafts in Documents" opens Documents templates, which lists the same legal templates (D-LEG-21) | PASS | PASS |
| TM | team member sees the same gallery with Use template on every card and the Documents link | PASS | PASS |
| TM | team member can open a generator drawer | PASS | PASS |
| TM | 44px touch targets at 375 | PASS | PASS |
| LA | advisor reads the catalogue (all cards, chips, disclaimer) | PASS | PASS |
| LA | advisor gets no Use template and no Documents link, and a read-only subtitle | PASS | PASS |
| LA | API refuses generate for the advisor (403) | PASS | PASS |
| LA | no dashes, no horizontal scroll, 44px at 375 | PASS | PASS |
| M | mentor gets the shell guard on /legal/templates and the API answers 403 | PASS | PASS |
