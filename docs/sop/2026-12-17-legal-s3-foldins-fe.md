# SOP: Legal slice 3 FE L3-4, slice-1 fold-ins (entity card, filing owners, linked documents)

**What shipped.** The last FE slice of Legal slice 3. `/legal` gains a **Company details** card (gap row 8,
D-LEG-31); each compliance filing gains an **owner** and **linked documents** (row 22, D-LEG-32), with an owner filter
and "Assigned to me"; the new `legal.compliance.assigned` notification opens the filing. PR:
`feature/legal-s3-foldins-fe` to `develop`. API: L3-D #282, migration `0116_legal_foldins`, guide
`cofoundaz-api/docs/fe-integration-guide-legal-entity-compliance-owners.md` (every shape here is from its live captures).

## Why
The PRD's entity summary card and the filing owner / linked docs were the two slice-1 gaps left open because the API
had no table for them. L3-D added the tables; this slice puts them on screen. The entity also feeds template auto-fill.

## How
- **Entity card** (`_components/EntityCard.tsx`, mounted at the top of the Formation page). `GET /legal/entity`
  drives it: a 403 renders nothing (mentor and the other denied roles get no card), `entity: null` shows "Add company
  details" to writers and "No company details added yet." to the advisor. Dropdowns come from the response's
  `options`, never hard-coded. **PUT replaces the whole card**, so the form always sends all five fields, blanks as
  `null`; leaving one out would silently clear it. Client checks: name required, formation date not in the future
  (UTC today, same clock as the API). API field errors land under their field.
- **Owner picker** (`ComplianceForms.tsx`, `FilingDrawer`). Options are `/team/members` filtered to founder and team
  member (the API 422s anyone else). A current owner who left stays selected as "Former member" with the hint "Pick a
  new owner". On edit, `owner_id` is sent **only when it changed** (`null` clears); this follows the API rule that an
  omitted owner is untouched, so a stale owner never blocks an unrelated edit.
- **Owner filter** (`compliance/page.tsx`). Server side: `?owner_id=` (no `me` shortcut, so "Assigned to me" sends
  `me.user.id`). Writers get members plus owners seen on filings; the advisor, who cannot list members, gets owners
  seen on unfiltered loads. The overdue banner and status counts follow the filtered set.
- **Linked documents** (`LinksDialog`). Writers open it from "Documents (n)" on a row: list with Remove, a picker of
  documents and **clean** uploads not yet linked, and Link. Each write returns the whole item, which replaces the row
  in place (no refetch). A trashed document shows struck through, "(in the Documents bin)". The detail drawer lists
  names (documents link into `/documents/{id}`); the advisor's view has `name: null`, detected by `linksHidden`, and
  shows only "n linked documents".
- **Notification.** `legalNotificationHref` already routes every `legal.compliance.*` with `item_id` to
  `/legal/compliance?item=<id>` (better than the payload's `href: /legal`), which highlights the row. Test added.
- **Template auto-fill chip.** `sourceChip('legal_entity')` reads "From your company details".
- Rejected: client-side owner filtering (the brief and guide name the server filter, and it scales); a separate
  owner column on phones (it is a line under the title instead, to keep cards short).

## What's involved
| Area | Files |
|---|---|
| API client | `lib/api/legal.ts` (owner/link types on `ComplianceItem`, `owner_id` filter, `addComplianceLink`, `removeComplianceLink`, `getLegalEntity`, `saveLegalEntity`) |
| Format | `lib/legal-format.ts` (`ownerLabel`, `linkCountLabel`, `linkLabel`, `linksHidden`), `lib/legal-templates-format.ts` (`legal_entity` chip) |
| UI | `app/(dashboard)/legal/_components/EntityCard.tsx` (new), `legal/page.tsx`, `_components/ComplianceForms.tsx`, `legal/compliance/page.tsx` |
| Tests | `EntityCard.test.tsx`, `ComplianceFoldins.test.tsx`, `compliance/compliance-foldins.test.tsx`, `lib/api/legal-foldins.test.ts` (new); `lib/legal-format.test.ts`, `lib/legal-templates-format.test.ts`, `legal-mobile-layout.test.tsx` (fixture gains the L3-D fields) |

No migration, no env, no new route.

## Verification
- Unit: the seven test files above (lint, typecheck clean locally; CI runs the full suite).
- Live every-control walk, F / TM / LA / M / other workspace at 1440 and 375: **80 / 80**
  (`docs/checklist/legal-s3-foldins-fe-walk.md`, evidence and re-run scripts in `legal-s3-foldins-fe-walk-evidence/`).
  One layout fix came out of it (the Owner filter label sat beside its select at 375).

## Operate / roll back
FE only; revert the PR. The API fields are additive, so the old FE keeps working against API #282.

## Follow-ups
- The notification payload's `href` is `/legal`; the FE ignores it in favour of the item link. If the API later
  sends a per-item `href`, nothing changes here.
- Due/overdue reminders now carry `owner_id`; the bell does not yet mark them "yours" (not requested for v1).
