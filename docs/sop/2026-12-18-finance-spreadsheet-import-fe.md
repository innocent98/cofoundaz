# SOP: Finance spreadsheet import, front end (FE IMP-1 + most of IMP-2)

## What shipped
Branch `feature/finance-import-fe`, one PR to `develop`. Founders, team members and accountants can upload a bank
statement or transaction sheet (`.csv` / `.xlsx`) on **Finance > Integrations**, map its columns (remembered per
layout), review exactly what will be added, confirm, see the import history, undo a whole import within 30 days and
discard a draft. Built against API IMP-0 #283, IMP-A #284 and IMP-B #285 (migration 0118), contract
`cofoundaz-api/docs/fe-integration-guide-finance-import.md` section 3. Design and decisions D-FIN-IMP-1..12:
`docs/superpowers/specs/2026-12-17-finance-spreadsheet-import-design.md`.

## Why
Founders whose bank is not on Mono (or who do not want to link it) still have a downloadable statement. The import puts
those rows in the same ledger as the bank feed (`source: "spreadsheet"`) without typing and without counting anything
twice.

## How
| Area | Change | Decision or trade-off |
|---|---|---|
| Entry | "Spreadsheet import" section under Payments and Bank on Integrations: upload button, Import history, Remembered layouts | Shown only to F, TM, AC (D-FIN-IMP-7); other roles never get past the page's 403 |
| Upload | Checked in the browser first (type, empty, 5 MB) with the same advice the API gives, then `POST /finance/imports`; on 201 the flow page opens | A **413 from the edge** (staging nginx caps bodies at 1 MB until #286/#288 is applied; HTML or JSON) reads "File is too large to upload. Split it ...", never HTML and without promising 5 MB. An upload with no response at all (an edge refusal without CORS headers) says the upload didn't go through and suggests splitting |
| Flow page | `/finance/integrations/import/[id]`, stepper Upload, Columns, Review, Done. A draft loads with `GET /preview`; a confirmed one answers 409 `IMPORT_ALREADY_CONFIRMED` and is shown as Done from `GET /imports/{id}`; 404 = expired or discarded | A page, not a dialog: the preview is wide and the founder may come back to a draft. A remembered layout skips straight to Review with "Change columns" |
| Columns | First rows of the file with the header row highlighted and clickable (uses `raw_head[].row`, not list position); a dropdown per role; three amount shapes; "Dates read as day/month (17/12 is 17 December)" with a switch; account with suggestions from earlier imports and layouts; "Remember this layout" (on) | Body built from known keys only (`balance_column` is never sent: the API refuses unknown keys). Client-side checks mirror `IMPORT_MAPPING_INVALID`; the API's field error is shown on the field too |
| Review | Tiles from `totals.to_import`, money in/out, date range (not `by_status`, which counts statuses not ticks); status filter chips with counts; row ticks; reasons in plain words; matched, possible-duplicate, payout, re-imported-file and draft-expiry notices | One `PATCH /rows` at a time; each answer's **new** `preview_token` replaces the old one. Confirm is disabled while a tick is in flight |
| Confirm | Sends the last token and `remember_layout`. 409 `IMPORT_PREVIEW_STALE` re-fetches the preview, shows "The preview changed since you last saw it, so nothing was imported" and waits for a new click | Never auto-confirms after a stale preview: the founder must see what is imported (design section 7) |
| Double submit | Upload, confirm, undo, discard and row ticks are guarded by a ref (a second click lands before React re-renders the disabled button). Discard keeps the guard on until the route changes; ticks are off while a filter page loads | |
| State changes elsewhere | A tick, filter or "load more" that answers 409 `IMPORT_ALREADY_CONFIRMED`, 404 or 403 goes through the page's handler: Done, "isn't available" or the role denial | |
| Change columns | "Back to review" returns without re-reading the file (ticks kept); the Columns step says previewing again restarts the ticks (the PUT clears them) | |
| Undo | Dialog fetches `GET /imports/{id}` for `undo.rows`, `undo.recategorised_rows` and `undo_until`, then `POST /undo` | States "removes exactly the N rows this import added, and nothing else" and the categories lost |
| Ledger | `TransactionSource` gains `spreadsheet`: label "Spreadsheet", category editable, row note links to Integrations ("undo the import to remove it") | Source filter on the ledger is not built (follow-up) |
| Errors | `toImportError` (`lib/api/finance-import.ts`) shows the API's `message` for every `IMPORT_*` code; `rows` / `max_rows` of `IMPORT_TOO_MANY_ROWS` are read from the top of `error` | Gateway pages (no JSON) show the step's fallback text |

## What's involved
| Path | What |
|---|---|
| `lib/api/finance-import.ts` (+ test) | Types from the captures, every call, `toImportError` |
| `lib/finance/importMapping.ts` (+ test) | Pure helpers: form from view, mapping body + validation, file check, undo copy, labels |
| `app/(dashboard)/finance/integrations/SpreadsheetImportSection.tsx` (+ test) | Upload, history (Continue, Discard, Details, Undo), layouts (Forget) |
| `app/(dashboard)/finance/integrations/UndoImportDialog.tsx` | Undo with live counts |
| `app/(dashboard)/finance/integrations/import/[id]/page.tsx` (+ test) | The flow |
| `app/(dashboard)/finance/integrations/page.tsx`, `app/(dashboard)/finance/page.tsx`, `lib/api/finance.ts` | Section wiring, `spreadsheet` source |
| `test/fixtures/finance/finance_import/impb_*.json` | The API's captured bodies, copied verbatim (the `preview_token` there is the API's labelled placeholder; tests use 64-hex stand-ins) |

No API change, no migration, no new dependency.

## Verification
- Local fast checks: `npm run typecheck`, `npm run lint` (0 errors; 3 pre-existing super-admin warnings), the touched
  tests (`lib/api/finance-import.test.ts`, `lib/finance/importMapping.test.ts`, `lib/api/finance.test.ts`, the two
  integrations test files): all green. Full suite, build and Playwright run on CI.
- Opus review of upload / confirm / undo (double submit, stale token, role gating): no HIGH; 4 MED + 3 LOW fixed with
  regression tests (toggle on a confirmed batch, discard double click, no-response upload, edge 413 wording). One LOW
  kept on purpose: a filtered page's fresh totals are not merged into the tiles; if the ledger moved, confirm answers
  `IMPORT_PREVIEW_STALE` and the page re-previews.
- CI e2e on the first push went red in `e2e/finance.spec.ts` (Finance integrations + axe): the spec's catch-all mock
  answers `/finance/imports` with `{}`, the section read `.imports` of nothing and the whole Integrations page fell
  to the Next error page. Fixed both ways: `listImports` / `listImportProfiles` read a missing list as empty (unit
  test), and the spec now mocks `GET /imports` and `GET /import-profiles` with real-shaped empty bodies.
- Every-control walk 2026-12-18 against the local API at 0118 (`docs/checklist/finance-import-fe-walk.md`): founder,
  team member, accountant (new, via the invite flow), a mentor (no access) and signed out, at 1440 and 375. 49 of 50
  rows passed first time. Proven live: the 5 MB rule without nginx (6 MB refused in the browser and by the API), a
  2.96 MB / 4,000-row file importing, stale token (one re-preview, no second confirm), double-click confirm and undo
  (one request each), cross-role undo (accountant undoes a team member's batch), remembered layout + already
  imported, and the mentor getting the denial with no import request. Two fixes came out of it: the sheet-switch
  message (a notes-first workbook was a dead end) and "1 rows" plurals (`rowCount`), both with unit tests.

## Operate / roll back
- Staging needs the nginx import location (API #286/#288) applied on the server before 1-5 MB files work; until then
  those get the "File is too large" message.
- Roll back = revert the PR. Imported rows stay in the ledger (they are ordinary rows with `source: spreadsheet`); a
  rolled-back FE simply has no undo button, and the API undo still works.

## Follow-ups
- Ledger source filter "Spreadsheet" and an "Imported" chip with the file name on hover (design section 12).
- ~~Sheet switch needs the columns chosen first~~ **Done 2026-12-18**, see "Sheet switch" below.
- The API guide says too many rows is refused on mapping; it is refused at upload (walk Finding 3).
- `IMPORT_BUSY`, `IMPORT_UNDO_EXPIRED`, `IMPORT_FILE_BLOCKED` and Paystack payout labels are not live-capturable (see
  the API guide's verification table); the FE shows their API message as-is and they are covered by unit tests only.

## Sheet switch (2026-12-18, walk Finding 1)

| | |
|---|---|
| What | The Columns step's **Sheet** select calls `PUT /imports/{id}/sheet` with `{sheet}` only (`setImportSheet` in `lib/api/finance-import.ts`), so a cover or notes sheet can be left like any other; the old "move the sheet to the front and upload again" message (`SHEET_SWITCH_BLOCKED`) is gone |
| Why | The API used to read another sheet only through a full mapping (API #289 added the sheet-only call and opens the first sheet with a header row on upload) |
| How | `changeSheet(sheet)` replaces the view; the Columns form is keyed on `sheet:header_row`, so it re-fills from the new `suggested_mapping` (or asks for a header row click when it is `null`). The API clears mapping, label and ticks, so `stale` is reset and no old `preview_token` survives a switch. Help text: "Switching sheet starts the columns again for that sheet." |
| Tests | `page.test.tsx`: switch to Notes sends only the name and shows its rows; switch back re-fills Date from the suggestion; the unknown-sheet 422 message shows. Fixtures are the API #289 live captures `impb_upload_notes_first_sheet_201`, `impb_sheet_put_notes`, `impb_sheet_put_statement`, `impb_error_sheet_unknown_422` |
| Not verified live | A browser walk of the switch on develop/stage (needs the API at `9ab0af44` or later on the stack the FE points at) |
