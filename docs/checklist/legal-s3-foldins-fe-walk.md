# Legal slice 3 FE L3-4 (fold-ins): every-control walk

**Result: 80 / 80 checks pass** (40 at 1440, 40 at 375), 2026-12-17, on branch `feature/legal-s3-foldins-fe`
(FE `next dev` on :3000 with `API_PROXY_TARGET=http://localhost:8000`, the shared local API at API develop
`69cf0eb8`, migration `0116_legal_foldins`).

| Role | Checks (both widths) |
|---|---|
| F founder | 52 / 52 |
| TM team member | 10 / 10 |
| LA legal advisor | 14 / 14 |
| M mentor (denied role) | 2 / 2 |
| X founder of another workspace | 2 / 2 |

Accounts come from `legal-s3-foldins-fe-walk-evidence/seed.py` (placeholders; credentials stay in a scratch
`walk-accounts.json`, never committed). It names the two team members, uploads a PDF and creates a document to link,
and adds a filing owned by the second team member, then removes that member so the walk starts from a "Former member".
Signup is rate limited per IP (one hour), so the re-runs used `reseed_former_owner.py` to add a fresh former-owner
filing (`WALK_RUN=desk2` for 1440, `phone2` for 375) without new accounts.

**What was walked live**
- Entity card (row 8, D-LEG-31) on `/legal`: empty state with "Add company details"; jurisdiction and all eight
  entity types come from the API's `options`; blank name and a future formation date are refused in the form; Cancel
  saves nothing; Save sends all five fields and the card shows them; clearing the registration number saves `null`
  (read back from `GET /legal/entity`: PUT replaces the whole card, so the form always sends every field); the card
  survives a reload. Team member edits too. Legal advisor reads, with no control, and the API refuses their save (403).
  Mentor: shell guard, no card, `GET /legal/entity` 403. Another workspace never sees this card.
- Owner (row 22, D-LEG-32): the picker lists founders and team members only (no advisor, mentor or removed member); a
  new filing assigned to the team member shows the owner on its row; a filing whose owner left reads "Former member",
  the edit drawer keeps that value and says "Pick a new owner", and saving with the founder replaces it.
- Owner filter: "Assigned to me" sends `?owner_id=<signed-in user>` (request observed) and shows only those filings;
  a member's name shows only theirs; Everyone brings all back. The advisor's filter lists owners seen on filings and has
  no "Assigned to me".
- Linked documents: "Documents" opens the drawer; the picker lists the document and the scanned upload; Link stays off
  until something is chosen; linking the document then the file lists both and drops them from the picker; Remove
  takes the file off; the row then reads "Documents (1)" and "1 linked document". The calendar detail drawer shows the
  owner and the document as a link into Documents. The advisor sees "1 linked document" and never the name, has no
  Documents control, and the API refuses them a link (403).
- `legal.compliance.assigned`: the team member's bell (1440 dropdown, 375 Notifications page) shows "You now own
  the filing: Annual return ..."; clicking it opens `/legal/compliance?item=<id>` with the row highlighted.
- Every screen opened: 44px targets at 375, no em or en dashes, no horizontal scroll.

**Fixed during the walk:** at 375 the "Owner" filter label sat beside its select (inline label); now a block label
above it, as the date filters are. **Script fixes (not product bugs):** waits for the entity card to finish loading
before reading it.

**Not exercised live:** a trashed linked document (`trashed: true`, shown struck through with "(in the Documents
bin)"; needs the document binned) and the due/overdue reminders' `owner_id` (scheduler timer). Both unit-tested or
API unit-tested.

**How to re-run.** `WALK_DIR=<scratch> <api venv>/bin/python seed.py`, then `WALK_DIR=<scratch>
PW_PATH=<worktree>/node_modules/playwright node walk.cjs 1440` and `... 375` (add `WALK_RUN` and run
`reseed_former_owner.py` first for a repeat on the same accounts). Evidence: `walk-*.log`, `walk-*.json`,
screenshots.

**Every check** (`{run}` is the per-width filing suffix)

| Role | Check | 1440 | 375 |
|---|---|---|---|
| F | entity card shows on /legal with the saved details and "Edit details" | PASS | PASS |
| F | form lists the API jurisdictions and all eight entity types, never hard-coded | PASS | PASS |
| F | blank name is refused in the form: "Enter the company's registered name." | PASS | PASS |
| F | a future formation date is refused: "The formation date can't be in the future." | PASS | PASS |
| F | touch targets 44px, no dashes, no horizontal scroll (entity form open) | PASS | PASS |
| F | Cancel closes the form and saves nothing | PASS | PASS |
| F | save all five fields: toast "Company details saved." and the card shows them | PASS | PASS |
| F | edit and clear the registration number: PUT clears it, the card says "Not added", the API agrees | PASS | PASS |
| F | the card survives a reload | PASS | PASS |
| F | touch targets 44px, no dashes, no horizontal scroll (/legal with the card) | PASS | PASS |
| F | a filing whose owner left reads "Former member" | PASS | PASS |
| F | owner picker lists founders and team members only (no advisor, mentor or leaver) | PASS | PASS |
| F | touch targets 44px, no dashes (Add filing drawer) | PASS | PASS |
| F | add "Annual return {run}" owned by the team member: toast, row shows the owner | PASS | PASS |
| F | edit the Former member filing: hint says to pick a new owner; pick the founder and save | PASS | PASS |
| F | owner filter: Assigned to me shows only the founder's filings (server ?owner_id=) | PASS | PASS |
| F | owner filter: the team member shows only their filing | PASS | PASS |
| F | owner filter: Everyone brings every filing back | PASS | PASS |
| F | touch targets 44px, no dashes, no horizontal scroll (Compliance with owners) | PASS | PASS |
| F | Documents opens "Linked documents": empty note, picker lists the document and the scanned file | PASS | PASS |
| F | Link with nothing chosen stays disabled | PASS | PASS |
| F | link the document, then the file: both listed, and no longer offered | PASS | PASS |
| F | touch targets 44px, no dashes (Linked documents drawer) | PASS | PASS |
| F | Remove the file: gone from the list; Done closes; the row reads "Documents (1)" and "1 linked document" | PASS | PASS |
| F | calendar detail drawer shows the owner and the linked document as a link into Documents | PASS | PASS |
| F | touch targets 44px, no dashes (detail drawer) | PASS | PASS |
| TM | the bell carries "You now own the filing: ..." and it opens the filing on Compliance, highlighted | PASS | PASS |
| TM | Assigned to me shows the team member's own filing | PASS | PASS |
| TM | team member edits the entity card (adds a registration number) and it saves | PASS | PASS |
| TM | team member has Documents on a filing and can open the linked documents drawer | PASS | PASS |
| TM | touch targets 44px, no dashes, no horizontal scroll (Compliance) | PASS | PASS |
| LA | advisor reads the entity card, with no Edit or Add control | PASS | PASS |
| LA | the API refuses the advisor a save (403) | PASS | PASS |
| LA | advisor sees owners and "1 linked document", but no Add filing, Edit or Documents control | PASS | PASS |
| LA | owner filter offers Everyone and owners seen on filings, no "Assigned to me" | PASS | PASS |
| LA | calendar detail drawer shows the link count, never the document name | PASS | PASS |
| LA | the API refuses the advisor a link (403) | PASS | PASS |
| LA | touch targets 44px, no dashes, no horizontal scroll (detail drawer) | PASS | PASS |
| M | mentor gets the shell guard on /legal, no company details card, and the API 403s the entity | PASS | PASS |
| X | another workspace sees its own entity card (empty or its own), never the first workspace's | PASS | PASS |
