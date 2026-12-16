# SOP: Legal slice 3 FE L3-2, Templates page

**What shipped.** `/legal/templates` on the real API: the grouped gallery from `GET /legal/templates`, the Fundraising
note, jurisdiction tags, the "Draft text, not yet reviewed by a lawyer" chip (D-LEG-20), the template disclaimer, and a
generator drawer built from each template's fields that creates the draft and opens it in Contract review. The
Templates tab is back in the Legal nav. PR: `feature/legal-s3-templates-fe` to `develop`, **stacked on FE L3-1**
(`feature/legal-s3-review-fe`), because Generate routes to the review page L3-1 adds. API: L3-A #279 (catalogue) and
L3-C #281 (generate). Closes the FE halves of gap rows 27 to 32 in `docs/checklist/legal-prd-gaps.md`.

## Why
The old gallery was seeded mock data and "Generate draft" only navigated to the mock review page (gap rows 27 to 32).
API L3-A serves one catalogue for Legal and Documents (D-LEG-19, D-LEG-21) and L3-C's generate creates the Documents
draft, a contract and a queued AI review in one call. Contracts:
`cofoundaz-api/docs/fe-integration-guide-legal-templates.md`, `fe-integration-guide-legal-generate-handoffs.md` §2.

## How
- **The API decides what shows.** Groups render in the order returned and a group the API leaves out is not drawn
  (production lists three templates in three groups; local and staging nine in five, behind
  `LEGAL_DRAFT_TEMPLATES_VISIBLE`). Nothing is hard-coded but the jurisdiction labels (`NG` Nigeria, `US-DE` Delaware,
  US, `GENERAL` No local law) and the closing "More legal drafts in Documents" link (`founder_agreement` lives only
  in Documents, D-LEG-21).
- **D-LEG-20 chip from `review_status`.** Any value other than `reviewed` shows the chip. Today every template is
  `draft`, the three production ones included, so the chip shows in production too (the guide says so; it is honest).
- **Generator from field definitions.** `GET /legal/templates/{key}` gives `form.fields` (text, longtext, date) with
  values auto-filled from the profile, Formation, today and template defaults; each prefilled field shows where its
  value came from until the founder edits it. Empty required fields are refused in the form with the API's own wording
  ("Fill in {label}."); a 422 from the API maps `values.<key>` onto the inputs. Title and other party are optional.
  The template disclaimer sits in the drawer above Generate.
- **Generate routes to the review.** 201 opens `/legal/review/{contract.id}`, which polls the queued review (L3-1).
  Over the AI allowance the API still creates the draft with a `skipped_budget` review: the toast says the review waits
  and the review page offers Run review. A template that disappeared (404) says so.
- **Roles.** Founder and team member generate. The legal advisor reads the catalogue (no Use template, no Documents
  link: advisors have no Documents access). Other roles never reach `/legal`.
- **Rejected:** a client-side copy of the catalogue; a separate "preview text" step (the review page shows the
  generated text); hiding the chip in production (it would claim a review that has not happened).

## What's involved
| Area | Files |
|---|---|
| API client | `lib/api/legal-templates.ts` (catalogue, detail, generate) |
| Display helpers | `lib/legal-templates-format.ts` (jurisdiction and source labels, chip copy, field error mapping) |
| Page | `app/(dashboard)/legal/templates/page.tsx` |
| Drawer | `app/(dashboard)/legal/_components/TemplateForms.tsx` (`GenerateDrawer`, `DraftChip`) |
| Nav | `app/(dashboard)/legal/layout.tsx` (Templates tab after Formation) |

## Verification
- Unit: `lib/legal-templates-format.test.ts`, `app/(dashboard)/legal/templates/templates-page.test.tsx` (groups from
  the capture, note, tags, chip by status, disclaimer, advisor read-only, 403, prefill chips, required refusal,
  generate body and routing, skipped budget, 422 mapping, 404).
- Live every-control walk at 1440 and 375: `docs/checklist/legal-s3-templates-fe-walk.md`.

## Operate / roll back
Revert the PR: the route redirects to `/legal` again. Production visibility of the six new drafts is the API's
`LEGAL_DRAFT_TEMPLATES_VISIBLE`, not an FE switch.

## Follow-ups
- D-LEG-20: once a lawyer is named and reads a template, the API marks it `reviewed` and the chip goes away on its own.
- `governing_law` will also fill from the entity card when API L3-D lands; no FE change needed (it arrives as a source).
