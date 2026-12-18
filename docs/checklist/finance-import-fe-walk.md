# Finance spreadsheet import FE: every-control walk (2026-12-18)

Branch `feature/finance-import-fe` (PR innocent98/cofoundaz#318), dev server on `localhost:3960` with
`API_PROXY_TARGET=http://localhost:8000`, local API on develop at migration **0118**. Workspace NovaPay
(`11ba2aa0-8c8d-4035-adb8-62530988ed44`).

**Accounts (local, throwaway test accounts only).** All use the local test password already recorded in
`docs/HANDOFF-master.md`. One host per role keeps cookies apart:

| Role | Account | Host |
|---|---|---|
| Founder (F) | `throwaway-founder@example.com` | `localhost:3960` |
| Team member (TM) | `rewalk-tm@example.com` | `tm.localhost:3960` |
| Accountant (AC) | `import-walk-accountant@example.com`, **new**: invited as accountant by the founder through the invite flow, signed up, verified by the console email link, accepted | `ac.localhost:3960` |
| No Finance access (M) | `bb-mentor-1@example.com` (mentor) | `m.localhost:3960` |

**Legend.** ✅ pass. ❌ defect (see Findings). ⚠ note, not a defect. Sizes: 1440 x 900 and 375 x 812.

**Test files** (built for the walk, not committed): `access-statement.csv` (505 B: 3 title rows, a blank row,
header on row 4, opening/closing balance rows, a bad amount, a `$` amount, a row matching a hand-added
transaction), `split.csv` (debit/credit columns), `big.csv` (20,000 rows, 1.8 MB), `mid-3mb.csv` (4,000 rows,
2.96 MB), `huge-6mb.csv` (6.28 MB), `old.xls`, `statement.pdf`, `two-sheets.xlsx` (a "Notes" sheet then a
"Transactions" sheet), `two-data.xlsx` (sheets "Dec" and "Nov" with the same columns). The `.xlsx` files were
written with the API's own `app/services/finance/xlsx.py` writer.

## 1. Signed out

| Control / check | Result |
|---|---|
| `/finance/integrations` | ✅ redirects to `/login?session=expired&next=…`; no import UI |
| `/finance/integrations/import/<id>` deep link | ✅ same redirect; after login `next` returns to the draft |

## 2. Founder, 1440: Integrations section and upload checks

| Control / check | Result |
|---|---|
| Section "Spreadsheet import" after Bank, subtitle names .xlsx/.csv, 5 MB, 5,000 rows | ✅ |
| `old.xls` | ✅ "This is an old Excel file (.xls)…"; **no request sent** |
| `statement.pdf` | ✅ "PDF statements can't be imported yet…"; no request sent |
| `huge-6mb.csv` (6.28 MB) | ✅ "File is too large. The file must be 5 MB or smaller…"; no request sent. The same file sent straight to the API gives 422 `IMPORT_FILE_TOO_LARGE` with the same text, so the app's own 5 MB rule holds without nginx in front |
| `big.csv` (20,000 rows) | ✅ POST 422, alert "This file has 20,001 rows; the most we can import at once is 5,000…" ⚠ see Finding 3 |
| `mid-3mb.csv` (2.96 MB, 4,000 rows) | ✅ accepted (201); Columns found header row 1; preview To add 4,000, Money out ₦8,398,000 (checked: Σ(100+i)), dates 1 to 28 Nov 2026; 100 rows, **Load more** → 200 rows (`?cursor=101`) |
| Discard draft (flow page) → dialog → confirm | ✅ one DELETE 200, back on Integrations, toast "Draft discarded. Nothing was added to your books.", history empty |

## 3. Founder, 1440: Columns step (`access-statement.csv`)

| Control / check | Result |
|---|---|
| Header detection | ✅ row 4 highlighted; raw rows 1, 2, 4-13 (blank row 3 keeps its number, as the guide says) |
| Click row 1 / row 4 | ✅ dropdown labels switch to row 1's cells (aria-pressed true), row 4 restores them |
| Amount radios signed / split / typed | ✅ each shows its own columns; "Positive numbers are money out" only for signed, ticks and unticks |
| Date order select auto / dmy / mdy | ✅ |
| Description = the date column → Preview | ✅ "Each column can only be used once." on the field + page banner; **no PUT sent** |
| Reference C, Category "Not in this file", Account "Access current" (datalist), Remember ticked | ✅ |
| Preview rows | ✅ one PUT 200, Review step |

## 4. Founder, 1440: Review, confirm, ledger, undo

| Control / check | Result |
|---|---|
| Tiles | ✅ To add 4, In ₦250,000, Out ₦53,500, 13 to 15 Dec 2026 |
| Notices | ✅ "1 row looks like ones already in your books…", draft expiry date |
| Row statuses | ✅ summary rows Skipped, row 10 "Already in your books / Matches a transaction you added by hand", row 11 "Amount not understood", row 12 "Not in naira" |
| Checkboxes | ✅ skipped and error rows disabled; aria-labels "Add row 10, …" / "Leave out row 6, …" |
| Filter chips All / New / Possible duplicate / Already in your books / Already imported / Skipped / Can't import | ✅ each shows only its rows; empty chip shows "No rows here." |
| Tick row 10 | ✅ PATCH 200, To add 5, In ₦340,000, button "Add 5 transactions"; untick → PATCH, back to 4 |
| Change columns → "Back to review" | ✅ keeps the ticks; hint explains Preview again resets them |
| **Stale token**: a hand-added transaction (13 Dec, ₦5,000 out) created through the API while the preview was open, then "Add 4 transactions" | ✅ confirm 409 → **one** preview re-fetch, **no second confirm**; banner "The preview changed since you last saw it, so nothing was imported."; row 6 now "Already in your books", button "Add 3 transactions" |
| **Double click** "Add 3 transactions" | ✅ exactly one confirm POST (200) |
| Done step | ✅ "3 transactions added…", Added 3, account Access current, undo deadline 17 Jan 2027 |
| View in Cash flow | ✅ the 3 rows show source "Spreadsheet" with an editable category |
| Integrations history | ✅ IMPORTED row, "By Victor Founder…, Undo until…", Details + Undo; Remembered layouts lists "Access current" |
| Re-upload the same file | ✅ Columns skipped ("Columns set from your remembered layout…"), warning "You imported this file on … as Access current…", 3 rows "Already imported" (disabled), button "Add 0 transactions" disabled, "No rows are ticked to import." |
| History draft row: Continue | ✅ links to the draft |
| History draft row: Discard draft → Cancel, then → Discard draft | ✅ Cancel keeps it; confirm sends one DELETE, toast "Draft access-statement.csv discarded…" |
| Details → Done page; Back to Integrations | ✅ |
| Undo this import → dialog | ✅ "removes the 3 transactions… 1 of them was given a category since; that category is lost…" (one row recategorised first); Keep the import closes it |
| History Undo → **double click** "Undo import" | ✅ one POST 200; row turns UNDONE "Undone by Victor Founder…"; toast "Import undone. 3 rows removed…"; ledger has 0 spreadsheet rows and keeps both hand-added rows |
| Forget layout → dialog → confirm | ✅ toast "Layout "Access current" forgotten. Your imports are unchanged."; section hides when empty |

## 5. Founder, 1440: XLSX

| Control / check | Result |
|---|---|
| `two-sheets.xlsx` | ✅ Sheet picker shows Notes / Transactions; opens on Notes (API: first visible non-empty sheet) with "We couldn't find the row with the column names" |
| Switch Notes → Transactions | ❌ → fixed, see Finding 1 |
| `two-data.xlsx` | ✅ split columns suggested; switch Dec → Nov sends one PUT and re-reads the Nov sheet |

## 6. Founder, 375 (same `two-data.xlsx` draft)

| Control / check | Result |
|---|---|
| Columns step | ✅ no page overflow (scrollWidth 375); raw-row table scrolls inside its own box |
| Review | ✅ tiles 2 x 2, chips wrap, "Add 1 transaction" and Change columns reachable above the bottom nav |
| Confirm → Done → Undo dialog (fits the screen) → Undo import | ✅ ⚠ "1 rows were removed" → fixed, see Finding 2 |

## 7. Team member (TM), 1440 + 375

| Control / check | Result |
|---|---|
| Section visible, history shows the founder's imports, account menu "Team Member" | ✅ |
| Upload `access-statement.csv` → Columns → Preview → "Add 3 transactions" | ✅ |
| 375: Integrations section | ✅ no overflow |

## 8. Accountant (AC), 1440 + 375

| Control / check | Result |
|---|---|
| Section visible, account menu "Accountant" | ✅ |
| Undo the **team member's** import from history | ✅ dialog counts right; one POST; "Undone by Walk Accountant…" |
| Upload `split.csv` (375) | ✅ split columns suggested (A date, C narration, E debit, F credit, B reference); preview To add 2, in ₦50,000, out ₦12,500; no overflow |
| Discard draft dialog at 375 | ✅ fits the screen; one DELETE |

## 9. Role without Finance (mentor), 1440 + 375

| Control / check | Result |
|---|---|
| Deep link `/finance/integrations/import/<id>` after login | ✅ "You don't have access to this page." at 1440 and 375; **no `/imports` request** from this host |
| Sidebar | ✅ no `/finance` links |
| API `GET /finance/imports` with the mentor's token | ✅ 403 `FORBIDDEN` |

## Findings

1. **❌ → fixed: a workbook whose first sheet is a cover or notes sheet was a dead end.** The API opens the first
   visible non-empty sheet, and `PUT /mapping` reads another sheet only with a full, valid mapping for it. The FE
   blocked the switch with "Choose the date, description and amount columns first", which a one-column notes
   sheet can never satisfy. **FE fix (this branch):** the message now says how to get past it (move the
   transactions sheet to the front or delete the other sheets in Excel, save, upload again); a unit test covers
   it. **API follow-up (not in this PR):** let a sheet change re-read that sheet and re-suggest the mapping
   (e.g. `PUT /mapping` with only `sheet`, or `GET …/preview?sheet=`), or skip sheets with no detectable header
   when choosing the default. **Closed 2026-12-18:** API #289 (merged `9ab0af44`) opens the first sheet with a
   header row on upload and adds `PUT /imports/{id}/sheet`; the FE sheet select now calls it with only the sheet
   name (branch `feature/finance-import-sheet-picker`), so any sheet, a notes sheet included, can be shown and left.
2. **⚠ → fixed: "1 rows were removed"** on the Done page after undo, and the same plural in the undo toast and
   history summary. Now `rowCount()` ("1 row" / "4,000 rows"), with a unit test.
3. **⚠ guide mismatch:** too many rows is refused at **upload** (422 `IMPORT_TOO_MANY_ROWS`), not on mapping as the
   FE guide implies. The FE shows the message on the upload alert, so the user sees it either way; the guide
   should say upload.
4. **⚠ environmental:** a full page reload on `localhost:3960` / `*.localhost:3960` signs the user out, because
   `/auth/refresh` returns 403 `CSRF_REJECTED` for an origin the local API does not allowlist. Not this feature;
   in-app navigation was used, and a fresh login on each host.
5. **⚠ minor, not changed:** ISO dates (`2026-11-10`) still show the "Dates read as day/month… if the range looks
   wrong" hint because the API returns `date_order.decided: false` for them.

## Clean-up

Both hand-added transactions deleted; every walk batch ended undone or discarded; remembered layouts deleted;
scratch API tokens removed. The accountant account `import-walk-accountant@example.com` stays as a local test
account for later walks.

**Totals:** 5 roles (F, TM, AC, mentor, signed out) at 1440 and 375; 50 table rows (most cover several
controls); 49 ✅ and 1 ❌ (Finding 1, fixed on this branch); one copy bug fixed (Finding 2); 3 notes (Findings 3-5).
