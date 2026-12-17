# Finance: transaction spreadsheet import (design)

Date: 2026-12-17. Status: **design, decisions D-FIN-IMP-1..12 open for Adebayo.** No code yet.

Ask (Adebayo, 2026-12-17): can founders upload their transaction sheet in Excel and have it processed like the
other sources? The lead confirmed it fits the ledger's source and dedupe design; Adebayo said "Start the design".

All API paths below are in `cofoundaz-api/` at develop `aafed796`; FE paths are in `cofoundaz/` at develop `70cb9ce`.

## 1. What the feature is (in the founder's words)

"My bank isn't on Mono (or I don't want to link it), but I can download my statement. Let me upload it and have
those transactions show up in Cash flow, Runway and Budgets, without typing them in, and without counting anything
twice."

The founder uploads a `.xlsx` or `.csv` on **Finance > Integrations**, tells us which column is which (once per
layout; we remember it), checks a preview of what will be added, and confirms. The rows land in the same ledger as
the Mono bank feed and are treated like bank rows from then on. A whole upload can be undone.

## 2. What already exists and is reused (do not rebuild)

| Piece | Where | How the import uses it |
|---|---|---|
| Ledger row | `app/db/models/finance.py:13` `Transaction`: `amount_minor` (int32, kobo) `:25`, `currency` default NGN `:26`, `direction` `:27`, `source` `:38`, `external_ref` `:48`, `connection_id` `:49` | Imported rows are ordinary `Transaction` rows |
| Source enum | `app/db/models/enums.py:473` `TransactionSource` (manual, bank, accounting, paystack, flutterwave, invoice, expense) | New value `spreadsheet` (11 chars, fits the column's `length=12`). The column is `native_enum=False` with no CHECK constraint (`alembic/versions/0039_finance_transactions.py:35`), so the new value needs no DDL |
| Provider dedupe | `uq_transactions_connection_ref` on `(connection_id, external_ref)` where `connection_id IS NOT NULL` (`finance.py:58`, created in `0065_finance_payments_core.py:98`) | Does **not** cover imports (they have no connection). A new partial unique index does (section 5) |
| Bank-feed importer | `app/services/finance/payments/importer.py:84` `import_items` | Same rules: NGN only (`:104`), amount `> 0` and `<= INT32_MAX` (`:107`), bank lines uncategorised (`:27-30`), Paystack payout tagging (`:139-153`) |
| Categories | `app/services/finance/categories.py:75` `normalize_category` (one spelling per workspace), `:22` `DEFAULT_CATEGORIES`, `:48` `PAYSTACK_PAYOUT_CATEGORY` | A mapped category column goes through `normalize_category` |
| Payout tagging (D-FIN-10) | `app/services/finance/payments/payouts.py:27` `narration_names_paystack`, `:34` `charges_cover`, `:51` `has_paystack` | Applied to imported credits exactly as to Mono credits |
| Read-only imported rows | `app/services/finance/service.py:112` `_IMPORTED_SOURCES`, `:137` "read-only except the category" | `spreadsheet` joins the set: category is editable, nothing else; rows leave only through a batch undo |
| Runway refresh after ledger change | `app/services/finance/runway.py:119` `evaluate_runway_alert`, `:163` `upsert_runway_signal` (called after delete at `app/api/v1/endpoints/finance.py:154-167`) | Called after confirm and after undo |
| Upload pipeline | `app/api/v1/endpoints/documents.py:150` 15 MB cap, chunked read `:397-403`; `app/services/documents/sniff.py:71` `sniff_content_type` (bytes decide, header is a claim; knows XLSX and CSV); `app/services/documents/scanner.py:39` `get_scanner()`; `get_storage().save_private` (`app/services/documents/files.py:64-96`) | Same three steps: sniff, scan, private storage |
| Zip-bomb guard pattern | `app/services/legal/contract_review.py:41` `MAX_DOCX_UNZIPPED`, `:45` `MAX_DOCX_XML`, `:233` `_check_docx_size` | Same idea, tighter numbers, plus a streaming byte count (section 7) |
| XLSX writer | `app/services/finance/xlsx.py` (dependency-free zip + XML writer, never writes formulas, `:1-8`) | The reader follows the same no-new-package trade-off |
| Audit | `app/platform/audit.py:9` `write_audit` (used by connections at `payments/connections.py:213`) | `finance.import.confirmed`, `finance.import.undone` |
| Roles | `app/db/models/enums.py:48` `FINANCE_ROLES` = founder, team member, accountant; connect/disconnect is founder-only (`app/api/v1/endpoints/finance_integrations.py:28`, D-FIN-2) | Section 9 |
| FE screen | `app/(dashboard)/finance/integrations/page.tsx`: payment section `:338`, bank section `:355`, `PageHeader` `:380`; `lib/api/finance.ts:68` `TransactionSource` | A third section, "Spreadsheet import", plus a new flow page |

**Known ledger limit that bites here:** `amount_minor` is a 32-bit integer, so one row is at most
**₦21,474,836.47** (schemas cap it at `app/schemas/finance.py:16`; the importer skips larger rows at
`importer.py:107`). A funded startup's statement will have bigger rows (a ₦50m raise). See D-FIN-IMP-10.

## 3. Flow

```
Integrations tab ──"Import a spreadsheet"──▶ 1 Upload ──▶ 2 Map columns ──▶ 3 Review ──▶ 4 Done
                                              │             ▲    │            │  ▲         │
                                              │  (layout    │    └─ change ───┘  │         └─ Undo (within window)
                                              │   remembered: skip to Review     │
                                              │   with mapping pre-filled) ──────┘
                                              └─ refused: wrong type, too big, unreadable, password, no header
```

1. **Upload.** One file, `.xlsx` or `.csv`. The API sniffs the bytes, scans, stores the file privately, opens a
   **draft batch** and reads the grid. For XLSX it lists the sheets and picks the first visible non-empty one.
2. **Detect the header row.** Among the first 30 rows, score each by how many cells match known header words
   (section 4.1). Pick the best row that scores at least 2 and is followed by a row whose suggested date column
   parses as a date. If none qualifies, the founder picks the header row from the first 15 raw rows shown.
3. **Column mapping.** If the header fingerprint matches a remembered layout (D-FIN-IMP-2), its mapping is applied
   and the founder goes straight to Review (with "Change columns" available). Otherwise the API suggests a mapping
   and the founder confirms or changes it:
   - **Date** (required). Plus a "day/month" or "month/day" switch, pre-set from the data (section 4.2).
   - **Description** (required). Banks call it Narration, Details, Remarks, Description.
   - **Amount**, one of three shapes:
     - *One signed amount* (`-5,000.00` is money out). Switch: "positive numbers are money out" for card exports.
     - *Separate money-in and money-out columns* (Credit / Debit, Deposit / Withdrawal, Lodgement / Withdrawal).
     - *Amount plus a type column* (`D`/`C`, `DR`/`CR`, `Debit`/`Credit`).
   - **Reference** (optional): shown in the preview and stored in the description suffix; not part of the dedupe key
     (section 5).
   - **Category** (optional): resolved through `normalize_category`.
   - **Account** (optional free text with suggestions from earlier imports, e.g. "GTBank current"): part of the
     dedupe key (D-FIN-IMP-11).
   - A **Balance** column, if present, is recognised and ignored in v1 (a running-balance check is a follow-up).
4. **Preview.** Every row is parsed with the mapping and given a status (section 6). The screen shows totals
   (rows to add, money in, money out, date range) and the rows with status chips, filterable by status. The
   founder can untick any row and tick a skipped match back in. Nothing is written to the ledger.
5. **Confirm.** The API re-parses the stored file with the saved mapping and overrides, re-checks duplicates
   against the ledger as it is now, and inserts all `include` rows in **one database transaction** (section 8).
6. **Done.** Summary of what happened, links to Cash flow, and the batch in **Import history** with Undo.

## 4. Parsing

All parsing is pure functions over a grid of cell strings (CSV) or typed cells (XLSX), unit-tested from fixture
files of the shapes below. Money goes through `Decimal`, never `float`.

### 4.1 Header words (case-insensitive, punctuation and spaces folded)

| Role | Words |
|---|---|
| Date | date, trans date, transaction date, txn date, posting date, post date, value date, tran date, date posted |
| Description | narration, description, details, transaction details, remarks, particulars, memo, beneficiary |
| Money out | debit, debits, withdrawal, withdrawals, dr, money out, paid out, debit amount |
| Money in | credit, credits, deposit, deposits, lodgement, lodgements, cr, money in, paid in, credit amount |
| Amount | amount, amount ngn, amount (₦), value, transaction amount |
| Type | type, dr/cr, d/c, debit/credit, transaction type |
| Reference | reference, ref, ref no, reference number, transaction ref, cheque no, session id |
| Category | category, class, account head |
| Balance | balance, running balance, available balance, closing balance, ledger balance |

When both Transaction date and Value date exist, Transaction date is suggested (it is when the money moved from
the founder's view); the founder can switch.

### 4.2 Dates

| Input | Read as |
|---|---|
| `17/12/2026`, `17-12-2026`, `17.12.2026`, `17/12/26` | day-first by default |
| `17-Dec-26`, `17-DEC-2026`, `17 Dec 2026`, `Dec 17, 2026` | month name, any case, 3 letters or full |
| `2026-12-17`, `2026-12-17T14:32:05`, `2026/12/17` | ISO, year first |
| Any of the above followed by a time (`14:32`, `14:32:05`, `02:31 PM`) | time dropped |
| XLSX numeric cell in a date column, or a cell whose style is a date format | Excel serial: days since 1899-12-30, or since 1904-01-01 when `workbook.xml` sets `date1904="1"`. Fraction (time) dropped |
| XLSX cell with `t="d"` | ISO date text |

- **Day/month order.** For slash, dash and dot dates the column is checked as a whole: any first part above 12
  means day-first; any second part above 12 means month-first; both means the column is mixed and those rows are
  errors. If nothing decides it, day-first (Nigerian statements) and the Map step shows "Dates read as day/month"
  with a switch. The FE must show this (section 12).
- **Two-digit years** are 2000 + yy.
- **Sanity:** a date before 2000-01-01 or after today + 1 day is an error ("Date looks wrong").
- Bank-feed dates are taken in UTC (`importer.py:160`), statement dates are Lagos-local; the overlap check
  allows a day either side (section 5.3).

### 4.3 Amounts

Steps, in order: trim; drop NBSP and spaces; take a trailing or leading `CR` / `DR` (case-insensitive) as the
direction; drop `₦`, `NGN`, a leading `N` followed by a digit; brackets `(5,000.00)` mean negative; a leading or
trailing `-` means negative; drop thousands commas; parse as `Decimal`; refuse more than 2 decimal places;
convert to kobo (`× 100`, exact).

| Cell | Result |
|---|---|
| `5,000.00` / `₦5,000` / `NGN 5000` / `N5,000.50` | 500000 / 500000 / 500000 / 500050 kobo |
| `(5,000.00)` / `-5000` / `5000-` | negative 500000 |
| `5,000.00 CR` / `DR 5,000.00` | in / out, 500000 |
| XLSX numeric `1234.5` (or `1.2345E3`) | 123450 kobo (the cell text is parsed as `Decimal`, rounded half-up to the kobo) |
| empty, `-`, `0`, `0.00` in one side of an in/out pair | that side is empty |
| `$100`, `USD 100`, `€`, `£` | error "Not in naira" (D-FIN-IMP-1) |
| `12.345`, `abc`, `1,00,0` | error "Amount not understood" |

**Direction.** Signed: positive is in (or out, with the switch). In/out pair: whichever side has a non-zero value;
both sides non-zero is an error. Type column: `D`, `DR`, `DEBIT`, `W`, `WITHDRAWAL` are out; `C`, `CR`, `CREDIT`,
`L`, `LODGEMENT`, `DEPOSIT` are in; anything else is an error. A `CR`/`DR` suffix on the amount wins over the sign.

**Zero** amounts are skipped ("Zero amount"); the ledger refuses them. **Above ₦21,474,836.47** is an error
("Too large for one ledger row") until D-FIN-IMP-10 is done.

### 4.4 Rows that are skipped, not errors

| Row | Rule | Shown as |
|---|---|---|
| Empty | every mapped cell empty | not shown, counted |
| Repeated header | the row's cells match the header row (statements exported from PDF repeat it per page) | skipped "Repeated header" |
| Opening / closing / summary | description matches `opening balance`, `closing balance`, `balance b/f`, `balance c/f`, `brought forward`, `carried forward`, `total`, `sub-total`, `subtotal`, `grand total` (whole-cell, case-insensitive) | skipped "Summary row" |
| Amount but no date | date empty, amount present | skipped "Summary row" |
| Continuation line | date and amount both empty, description present, directly after a parsed row | appended to the previous row's description (some bank exports wrap long narrations onto a second row) |
| Rows above the header | everything before the header row (bank name, account number, period) | not shown |

Descriptions are trimmed, whitespace-collapsed and cut to 300 characters (the column is `String(300)`,
`finance.py:23`); a reference, if mapped, is appended as ` (Ref: …)` within the 300.

## 5. Dedupe

Three layers, from exact to fuzzy.

### 5.1 Exact, enforced by the database: re-uploading the same rows adds nothing

Each parsed row gets

```
external_ref = "sheet:" + sha256(
    account_key | date (ISO) | direction | amount_minor | description_key | occurrence
)[:40]
```

- `account_key` = folded account label, or empty (D-FIN-IMP-11).
- `description_key` = description folded (casefold, non-alphanumerics removed, whitespace collapsed), **before**
  the reference suffix. The reference is left out on purpose: one bank's CSV and XLSX exports of the same month do
  not always both carry it, and a key that changes with the layout would double-count.
- `occurrence` = 1, 2, 3 … for rows in this file with the same `(account_key, date, direction, amount, description_key)`.
  Two genuine ₦5,000 POS debits with the same narration on the same day become `…|1` and `…|2`, so both are kept,
  and a re-upload of the same file produces the same two keys and adds neither.
- **Overlapping statements** (Jan to Mar, then Feb to Apr): the Feb and Mar rows produce the same keys in both
  files, because statements cover whole days and occurrence is counted per identical tuple, not per file
  position. If a boundary day is partial in the first file (one of two identical rows), the second file's `|1`
  matches and its `|2` is new, which is correct.

New partial unique index (migration in section 10):

```
uq_transactions_startup_sheet_ref ON transactions (startup_id, external_ref) WHERE source = 'spreadsheet'
```

Confirm inserts with `ON CONFLICT DO NOTHING` on that index; rows that conflict are counted as duplicates. The
preview marks them in advance as **"Already imported"** (excluded, cannot be ticked back in).

### 5.2 Fuzzy, inside earlier imports: a different layout of the same account

If a row has no exact match but an earlier `spreadsheet` row in the workspace has the same account, date,
direction and amount and a different description, the preview marks it **"Possible duplicate"** and leaves it
**included** with a warning: two different payments of the same amount on the same day are common, so the
founder decides.

### 5.3 Overlap with rows that came from other sources

The real double-count risk is money already in the ledger from somewhere else:

| Existing row | Match rule | Default |
|---|---|---|
| `bank` (Mono feed) | same direction and amount, date within ±1 day (UTC vs Lagos) | **Excluded**, "Already from your bank feed" |
| `invoice` inflow (an invoice marked paid) | inflow, same amount, date within ±3 days | **Excluded**, "Matches invoice INV-… paid on …" |
| `expense` outflow | outflow, same amount, date within ±3 days | **Excluded**, "Matches expense … on …" |
| `manual` | same direction and amount, date within ±1 day | **Excluded**, "Matches a transaction you added by hand" |
| `paystack` / `flutterwave` | not matched: a provider's charge is gross revenue and the bank credit is the payout; payout tagging (section 6) handles that pair, as it does for Mono (D-FIN-10) | n/a |

Matching is **count-aware**: if the sheet has two ₦5,000 debits on a day and the bank feed has one, only one sheet
row is marked as matched. Each existing row can absorb one sheet row. All defaults are D-FIN-IMP-8; every
excluded match can be ticked back in.

There is no reliable shared id between a Mono line and a statement line (Mono's `external_ref` is Mono's own
transaction id, `payments/mono.py:225`), which is why this layer is fuzzy and the founder has the last word.

## 6. Categorisation (D-FIN-IMP-6)

Same as the bank feed, so imported and Mono rows behave identically on every page:

1. A mapped **category column** value goes through `normalize_category` (`categories.py:75`), so "hosting" files
   under an existing "Hosting". Empty stays uncategorised.
2. **Payout tagging** (D-FIN-10): a credit whose description names Paystack (`payouts.py:27`) and that recent
   Paystack charges cover (`payouts.py:34`) is filed as "Paystack payout" and kept out of revenue and cash, exactly
   as `importer.py:139-153` does. Only when the workspace has Paystack connected (`payouts.py:51`).
3. Everything else is **uncategorised** and shows the ledger's "Needs a category" chip (`importer.py:27-28`).
   No keyword rules and no AI in v1.

## 7. Limits and safety

| Limit | Value | Why |
|---|---|---|
| File size | **5 MB** (refused while streaming, like `documents.py:397-403`) | A year of a busy account as CSV is under 1 MB |
| File types | `.xlsx`, `.csv` only (D-FIN-IMP-4) | Sniffed from the bytes with `sniff_content_type` (`sniff.py:71`), never trusted from the header |
| Data rows | **5,000** per file (D-FIN-IMP-5); more is refused before preview with the count | Keeps every step synchronous (section 8) |
| Columns | 50 | Wider sheets are not statements |
| Header search | first 30 rows | |
| XLSX zip | at most 100 entries; total uncompressed at most **40 MB**; any one part at most **25 MB**; compression ratio per entry at most 100:1 | Checked from the central directory first (as `contract_review.py:233`), then **enforced again while reading**: each part is read in chunks with a running byte count, because central-directory sizes can lie |
| Shared strings | at most 200,000 entries and 20 M characters | Bounds memory |
| CSV | UTF-8 (BOM allowed), then Windows-1252 fallback; NUL bytes refused; delimiter sniffed among `,` `;` tab `|`; `csv.field_size_limit` 10,000 | |

**XLSX reader: bounded stdlib zip + XML, no new package (recommended over `openpyxl`).** `openpyxl` would add a
package and its `et-xmlfile` dependency to the image, reads far more of the format than we need, and only uses
`defusedxml` when that is also installed (it is not in `poetry.lock`). Our need is narrow: one sheet's cell values.
The reader, `app/services/finance/xlsx_read.py` beside the writer:

- Reads only `xl/workbook.xml` (sheet names, visibility, `date1904`), `xl/_rels/workbook.xml.rels` (sheet
  targets: must resolve inside `xl/`, no `..`, no absolute path, no external target), `xl/sharedStrings.xml`,
  `xl/styles.xml` (`numFmts` and `cellXfs`, to know which numeric cells are dates) and the chosen worksheet.
  Everything else in the zip (macros, images, external links, pivot caches) is never opened.
- **No DTDs:** before parsing, each part's bytes are checked for `<!DOCTYPE` and `<!ENTITY`; either refuses the
  file. OOXML never needs a DTD, so this costs nothing and removes entity expansion and external entities
  entirely. Parsing then uses `xml.etree.ElementTree.iterparse` (expat; resolves no external entities) and clears
  each `<row>` after use, so memory stays flat.
- **Formulas are never evaluated.** A cell's `<f>` is ignored; its cached `<v>` is used. A formula with no cached
  value (a file written by a script and never opened in Excel) is read as empty and flagged "Formula with no saved
  value: open and save the file in Excel, then upload again".
- Cell types: `s` (shared string, index bounds-checked), `inlineStr`, `str` (formula text result), `n` or none
  (number), `b`, `d` (ISO date), `e` (error: empty plus a warning).
- Merged cells: the value is in the top-left cell; the others read empty (fine for statements).
- A password-protected `.xlsx` is an OLE file, not a zip, as is legacy `.xls`: both fail the sniff and get their
  own message (section 11).

**Other safety:**

- **Virus scan:** the same `get_scanner().scan(content, filename)` (`scanner.py:39`) on upload; `blocked` refuses
  the file and stores nothing. Honest note for Adebayo: the scanner is still the no-op placeholder
  (`scanner.py:7-12`), so this is the same protection Documents has today, no more.
- **Private storage:** `finance-imports/{startup_id}/{batch_id}.{ext}`, never public, never served back. Deleted
  when a draft expires (24 h), on undo, and when the undo window ends (D-FIN-IMP-3).
- **Nothing is written to the ledger before confirm.** Upload, mapping and preview touch only the batch row.
- **One transaction per confirm:** all inserts, the batch status change, the audit row and the profile save
  commit together or not at all.
- **Concurrency:** confirm and undo take `SELECT … FOR UPDATE` on the batch and a transaction-scoped advisory lock
  per workspace, so two confirms of one batch, or two batches with overlapping rows at once, cannot double-insert
  (the unique index is the backstop). A second click gets `409 IMPORT_BUSY` or `IMPORT_ALREADY_CONFIRMED`.
- **Stale preview:** the preview returns a `preview_token` (hash of mapping + overrides + file sha256). Confirm
  must send it; a mismatch is `409 IMPORT_PREVIEW_STALE`. The FE never imports something the founder did not see.
- **Spreadsheet text stays text.** Descriptions are stored as typed; the ledger export already writes every cell
  as an inline string and never as a formula (`xlsx.py:5-7`), so a narration starting with `=` cannot execute
  when exported.
- **Rate limit:** uploads 10 per minute per user (the limiter used on other uploads).

## 8. Big files: synchronous, no worker

With 5,000 rows and 5 MB, every step runs inside the request:

| Step | Cost at the cap |
|---|---|
| Parse XLSX (streamed) or CSV | well under a second |
| Duplicate checks | one indexed query for existing `spreadsheet` refs in the file's date range, one for other-source rows in that range (±3 days); matched in memory |
| Confirm | one multi-row `INSERT … ON CONFLICT DO NOTHING RETURNING id` |

A worker job adds polling, a "still importing" state and failure recovery for no gain at this size. If D-FIN-IMP-5
is ever raised past about 20,000 rows, confirm moves to a job (`job_dispatcher.enqueue`, as
`app/services/finance/model_service.py:72` does) with the batch in an `importing` state; the API shapes below
already carry `status`, so the FE would only add polling.

The mapping step re-reads the stored file on each change rather than keeping the parsed grid in the database: it is
bounded (5 MB) and avoids a large JSONB column.

## 9. Roles, audit and undo

| Action | Founder | Team member | Accountant | Others |
|---|---|---|---|---|
| See Import history | ✅ | ✅ | ✅ | 403 (no Finance access) |
| Upload, map, preview, confirm | ✅ | ✅ | ✅ | 403 |
| Undo a batch | ✅ | ✅ | ✅ | 403 |
| Delete a remembered layout | ✅ | ✅ | ✅ | 403 |

Recommended (D-FIN-IMP-7): **all of `FINANCE_ROLES`** (`enums.py:48`), because each of them can already add and
delete manual transactions (`finance.py:154`, `_finance`). Importing is data entry, not connecting an outside
account, so the founder-only rule for keys (D-FIN-2) does not apply. The brief that started this design said
"F + TM"; the code's Finance roles also include the accountant, who is the person most likely to hold the
statement, hence the recommendation.

**Audit:** `write_audit(db, "finance.import.confirmed", actor_user_id, startup_id, entity_type="finance_import_batch",
entity_id=batch.id)`, and `finance.import.undone` the same way. The batch row itself keeps who, when, file name,
file sha256, mapping, counts and money totals, forever (it outlives the file and the rows).

**Undo (D-FIN-IMP-3):** removes every ledger row with `import_batch_id = batch.id`, in one transaction, then
refreshes runway (`runway.py:119`, `:163`). Allowed for **30 days** after confirm. The confirm dialog for undo
says how many rows will go, and how many of them have been given a category since (those categories are lost).
After undo the batch shows "Undone by … on …"; its rows' keys are free again, so the same file can be imported
again with a better mapping. After the window, the batch is permanent and the stored file is deleted.

Single imported rows cannot be deleted (they are read-only except category, like Mono rows). A wrong row is fixed
by unticking it in the preview, or by undoing the batch and importing again.

## 10. Data model (one migration)

Migration `0116_finance_imports`, `down_revision = "0115_legal_contracts"` (develop's single head today; checked by
reading the chain: 0112 → 0114 → 0113 → 0115). **If API L3-D's `legal_entities` migration lands first, take the
next number and re-chain onto that head; run `alembic heads` when building.**

`finance_import_batches`

| Column | Type | Notes |
|---|---|---|
| `id`, `created_at`, `updated_at` | UUID, timestamps | mixins |
| `startup_id` | UUID FK `startups.id` CASCADE, indexed | |
| `created_by_user_id` | UUID | |
| `status` | String(12) | `draft`, `imported`, `undone`, `expired` (`importing` reserved for section 8) |
| `filename` | String(200) | sanitised display name |
| `file_kind` | String(4) | `xlsx`, `csv` |
| `file_sha256` | String(64) | |
| `size_bytes` | Integer | |
| `storage_key` | String(300) nullable | null once the file is deleted |
| `scan_status` | String(12) | `ScanStatus` values |
| `sheet_name` | String(100) nullable | |
| `header_row` | Integer nullable | 1-based |
| `mapping` | JSONB nullable | section 11 shape |
| `overrides` | JSONB | `{"include": [row numbers], "exclude": [row numbers]}` |
| `account_label` | String(80) nullable | |
| `summary` | JSONB nullable | counts and totals at confirm |
| `date_from`, `date_to` | Date nullable | of imported rows |
| `imported_at`, `undo_until`, `undone_at` | DateTime tz nullable | |
| `undone_by_user_id` | UUID nullable | |

Index `(startup_id, created_at)`.

`finance_import_profiles` (remembered layouts, D-FIN-IMP-2)

| Column | Notes |
|---|---|
| `id`, `startup_id` (FK CASCADE), `created_at`, `updated_at` | |
| `fingerprint` String(64) | sha256 of the folded header cells in order |
| `label` String(80) | defaults to the account label or the file name |
| `mapping` JSONB | |
| `account_label` String(80) nullable | |
| `last_used_at` DateTime tz | |

Unique `(startup_id, fingerprint)`.

`transactions`: add `import_batch_id` UUID FK `finance_import_batches.id` `ON DELETE SET NULL`, nullable, indexed;
add partial unique index `uq_transactions_startup_sheet_ref` (section 5.1). Code-only: `TransactionSource.spreadsheet`,
added to `_IMPORTED_SOURCES`, and to the FE `TransactionSource` union (`lib/api/finance.ts:68`).

Housekeeping job (existing scheduler): expire drafts older than 24 h (delete file, `status=expired`); delete the
stored file of batches past `undo_until`.

## 11. API (all under `/api/v1/finance`, workspace-scoped, Finance roles)

Shapes are the design's intent. The FE guide for each API slice will replace them with live captures, as the
house rule requires.

| Method and path | Does |
|---|---|
| `POST /imports` (multipart `file`) | Sniff, scan, store, open a draft, detect header, suggest or apply a remembered mapping. `201` with the batch and its first preview |
| `GET /imports` | Import history, newest first, keyset-paged |
| `GET /imports/{id}` | One batch |
| `PUT /imports/{id}/mapping` | Set sheet, header row and mapping; returns the new preview |
| `GET /imports/{id}/preview?status=&cursor=` | Preview rows, 100 a page, filterable by status |
| `PATCH /imports/{id}/rows` | `{"include": [12, 40], "exclude": [7]}`; returns the new totals and token |
| `POST /imports/{id}/confirm` | `{"preview_token": "…", "remember_layout": true}`; writes the rows; returns the batch with `summary` |
| `POST /imports/{id}/undo` | Undo within the window |
| `DELETE /imports/{id}` | Discard a draft (file deleted) |
| `GET /import-profiles`, `DELETE /import-profiles/{id}` | Remembered layouts |

Mapping body:

```json
{
  "sheet": "Statement",
  "header_row": 9,
  "date_column": 0,
  "date_order": "dmy",
  "description_column": 2,
  "amount_mode": "split",
  "amount_column": null,
  "positive_is": "in",
  "in_column": 5,
  "out_column": 4,
  "type_column": null,
  "reference_column": 1,
  "category_column": null,
  "account_label": "GTBank current"
}
```

Preview response (`data`):

```json
{
  "batch": {"id": "00000000-0000-0000-0000-00000000aaaa", "status": "draft", "filename": "statement-nov.xlsx",
            "file_kind": "xlsx", "sheets": [{"name": "Statement", "index": 0}], "sheet": "Statement",
            "header_row": 9, "profile": {"id": "00000000-0000-0000-0000-00000000bbbb", "label": "GTBank current"}},
  "header": ["Trans. Date", "Reference", "Narration", "Value Date", "Debit", "Credit", "Balance"],
  "raw_head": [["GUARANTY TRUST BANK"], ["Account: placeholder"], "…"],
  "totals": {"rows": 412, "to_import": 380, "money_in_minor": 1250000000, "money_out_minor": 980000000,
             "date_from": "2026-11-01", "date_to": "2026-11-30",
             "by_status": {"ok": 380, "already_imported": 0, "possible_duplicate": 3, "matches_existing": 18,
                           "skipped": 9, "error": 5}},
  "preview_token": "placeholder-token",
  "rows": [
    {"row": 10, "status": "ok", "include": true, "reason": null,
     "parsed": {"date": "2026-11-01", "description": "POS PURCHASE SHOPRITE (Ref: S12345)", "amount_minor": 1250000,
                "direction": "out", "category": null},
     "raw": ["01/11/2026", "S12345", "POS PURCHASE SHOPRITE", "01/11/2026", "12,500.00", "", "4,302,110.20"]},
    {"row": 11, "status": "matches_existing", "include": false,
     "reason": {"code": "bank_feed", "text": "Already from your bank feed", "transaction_id": "00000000-0000-0000-0000-00000000cccc"},
     "parsed": {"…": "…"}, "raw": ["…"]},
    {"row": 14, "status": "error", "include": false,
     "reason": {"code": "amount", "text": "Amount not understood"}, "parsed": null, "raw": ["…"]}
  ]
}
```

Row `status` values: `ok`, `already_imported`, `possible_duplicate` (included by default), `matches_existing`
(excluded by default), `skipped` (repeated header, summary, zero), `error` (cannot be included).

Errors (`code`, status):

| Code | Status | When |
|---|---|---|
| `IMPORT_FILE_TYPE` | 422 | not CSV or XLSX; `.xls` and password-protected files get their own message (D-FIN-IMP-4) |
| `IMPORT_FILE_TOO_LARGE` | 422 | over 5 MB |
| `IMPORT_TOO_MANY_ROWS` | 422 | over the row cap; message carries the count |
| `IMPORT_UNREADABLE` | 422 | broken zip, DTD found, limits in section 7 exceeded, bad encoding |
| `IMPORT_FILE_BLOCKED` | 422 | the scanner said `blocked` |
| `IMPORT_MAPPING_INVALID` | 422 | missing date or description, a column used twice, amount shape incomplete; `field` names the key |
| `IMPORT_NOTHING_TO_IMPORT` | 422 | confirm with zero included rows |
| `IMPORT_PREVIEW_STALE` | 409 | token mismatch |
| `IMPORT_ALREADY_CONFIRMED` | 409 | confirm of a batch that is not a draft |
| `IMPORT_BUSY` | 409 | another confirm or undo of this workspace is running |
| `IMPORT_UNDO_EXPIRED` | 409 | after `undo_until` |
| `NOT_FOUND` | 404 | other workspace's batch, or expired draft |

## 12. FE

- **Integrations page** (`app/(dashboard)/finance/integrations/page.tsx`): a third section under Payments
  (`:338`) and Bank (`:355`), **"Spreadsheet import"**: one card, "Upload a bank statement or transaction sheet
  (.xlsx or .csv). We'll show you exactly what will be added before anything changes.", button **Import a
  spreadsheet**, and **Import history** below it (file, account, date range, rows added, by, when, status, Undo
  until date).
- **Flow page** `app/(dashboard)/finance/integrations/import/[id]/page.tsx` (a page, not a dialog: the preview is a
  wide table and the founder may come back to a draft): stepper Upload, Columns, Review, Done.
  - Columns: sheet picker, raw first 15 rows with the header row highlighted and clickable, a dropdown per role,
    amount shape radio, "Dates read as day/month" switch, account combobox, "Remember this layout" checkbox (on).
  - Review: totals tiles; status filter chips with counts; table with tick boxes; reasons in plain words; Confirm
    button shows "Add 380 transactions".
  - Done: summary, "View in Cash flow", Undo.
- **Ledger:** rows with `source = "spreadsheet"` show an "Imported" chip with the file name on hover, and the
  source filter gets "Spreadsheet".

**UX consequences the FE must surface (not optional):**

1. **Date order** is a guess when no day is above 12: show "Dates read as day/month (17/12 is 17 December)" on
   the Columns step with the switch, and repeat the date range on Review.
2. **Matched rows are left out by default:** the Review step says "18 rows look like ones already in your books
   (from your bank feed, invoices or expenses) and are left out. Tick any you want to add anyway."
3. **Undo removes the whole batch** and any categories given since; the dialog states both counts and the undo
   deadline.
4. **Rows over ₦21,474,836.47** are refused (until D-FIN-IMP-10): show the reason on the row and in the totals.
5. **Non-naira rows** are refused with "Not in naira".
6. **Payout tagging:** rows tagged "Paystack payout" are not revenue; the Review step labels them.
7. **Formulas without a saved value** read as empty: show the "open and save in Excel" hint.

## 13. Slices

Each API slice is one PR with SOP, checklist ticks and an FE guide from live captures; each FE slice is one PR
with an every-control walk at 1440 and 375 for F, TM, AC and one non-Finance role (403 path).

| Slice | Contents | Migration |
|---|---|---|
| **API IMP-0** (if D-FIN-IMP-10 = widen) | `transactions.amount_minor` to `BIGINT`, schema caps raised in `schemas/finance.py`, `expense.py`, `invoice.py`, importer cap; FE number handling checked | `0116_ledger_amount_bigint` (or next free) |
| **API IMP-A** | Parsers (CSV, bounded XLSX reader, dates, amounts, skip rules) as pure, fixture-tested modules; header detection and mapping suggestion. No endpoints | none |
| **API IMP-B** | Batches and profiles, `spreadsheet` source, `import_batch_id`, partial unique index, endpoints upload/mapping/preview/rows/confirm/list/get/discard, dedupe layers 5.1 to 5.3, categorisation, audit, runway refresh, rate limit | `0116_finance_imports` (or next free after IMP-0 / L3-D) |
| **API IMP-C** | Undo with window, housekeeping job (draft expiry, file purge), profiles list/delete | none |
| **FE IMP-1** | Integrations section, Import history, flow page Upload + Columns + Review + Done, API client and types | n/a |
| **FE IMP-2** | Undo dialog, ledger chip and source filter, remembered-layout management | n/a |

Order: IMP-0 (if chosen) → A → B → C; FE IMP-1 after B is merged with its guide; FE IMP-2 after C.

## 14. Verification (what "done" will mean)

- Parser fixtures: a GTBank-style XLSX (title rows, split debit/credit, repeated headers), an Access-style CSV
  (signed amount, `dd-MMM-yy`), a Zenith-style CSV (amount + `DR`/`CR` column), an Excel-serial-date XLSX, a
  1904-date XLSX, a formula sheet with and without cached values. All built by the test suite, no real statements
  in the repo.
- Hostile fixtures: zip bomb (ratio and streamed size), DTD and entity parts, `..` and external rels targets,
  `.xls`, password-protected file, executable renamed `.csv`, 5,001 rows.
- Dedupe: the same file twice adds nothing; overlapping months add only the new days; two identical POS debits both
  land; one bank-feed row absorbs exactly one of two matching sheet rows; concurrent double confirm inserts once.
- Live journey for the FE guide: upload, map, preview, toggle, confirm, list, undo, with captured bodies.

## 15. Decisions for Adebayo (recommendation first)

| ID | Question | Recommendation | Alternatives |
|---|---|---|---|
| D-FIN-IMP-1 | Currencies | **Naira only** (as D-FIN-6 and the bank feed); other currencies are errors on the row | Accept other currencies stored as-is (every total ignores them today), or convert at an FX rate (new rate source) |
| D-FIN-IMP-2 | Remember a column mapping per sheet layout? | **Yes**, per workspace, keyed by the header row's fingerprint; applied automatically and still shown on Review | Ask every time |
| D-FIN-IMP-3 | Undo of a whole batch, and for how long? | **Yes, 30 days** after import, then permanent and the file is deleted | No undo; or undo forever (file kept forever) |
| D-FIN-IMP-4 | File types | **CSV and XLSX only**; `.xls` gets "Save it as .xlsx or CSV in Excel and upload again" | Also `.xls` (needs a BIFF reader package such as `xlrd`, old and complex binary format) |
| D-FIN-IMP-5 | Max rows per file (and size) | **5,000 rows, 5 MB**: everything synchronous | 20,000 rows with a worker job |
| D-FIN-IMP-6 | Auto-categorise? | **Like the bank feed:** use a category column if mapped, tag Paystack payouts, leave the rest "Needs a category". No AI, no keyword rules | Keyword rules (e.g. "MTN" → Utilities); or AI suggestions (budget cost) |
| D-FIN-IMP-7 | Who may import and undo? | **Founder, team member and accountant** (`FINANCE_ROLES`), the people who can already add and delete transactions | Founder and team member only; or founder only |
| D-FIN-IMP-8 | Rows that match money already in the books (bank feed, paid invoice, expense, manual) | **Left out by default**, each with its reason, and can be ticked back in | Included by default with a warning |
| D-FIN-IMP-9 | Ledger source of imported rows | **New source `spreadsheet`**, read-only except category, like other imports; removed only by batch undo | Reuse `bank` (cannot then tell feed from upload, or undo cleanly) |
| D-FIN-IMP-10 | One ledger row is capped at ₦21,474,836.47 (32-bit column). Statements of funded startups exceed it | **Widen `amount_minor` to BIGINT first** (slice IMP-0), which also fixes the same cap for manual rows, invoices, expenses and Mono | Ship the import with the cap and refuse bigger rows (a ₦50m raise could not be imported) |
| D-FIN-IMP-11 | Account label on each upload | **Optional, suggested from earlier uploads, part of the duplicate key**, so two accounts with an identical line on the same day both count | No account concept (rare identical lines across two accounts would be dropped as duplicates) |
| D-FIN-IMP-12 | Keep the uploaded file? | **Private, only while undo is possible** (draft 24 h; imported 30 days), then deleted; the batch record stays | Keep it forever in Documents; or never store it (then mapping changes need a re-upload) |

## 16. Out of scope for v1

PDF statements (would need table extraction), Google Sheets links, running-balance consistency check, keyword or AI
categorisation, per-row delete of imported rows, scheduled re-import from email, non-naira accounts, linking an
import to a Mono connection.
