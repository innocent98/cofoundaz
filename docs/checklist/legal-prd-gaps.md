# Legal & Compliance: PRD + UI gap list (2026-11-13)

Source of truth: `Cofoundaz_Technical_PRD.md` Module 13 (§13.1 to §13.6, API, entities, events, notifications, and the
access line "F, LA (read/comment Legal module + shared docs, upload reviewed drafts), TM (granted)") and the designed UI in
`app/(dashboard)/legal/*`. Design and decisions: API repo
`docs/superpowers/specs/2026-10-17-module-13-legal-compliance-slice1-design.md` (D1..D24).

**How it was checked:** a read-only code inventory of both repos (FE `develop` `1fc2fe0`, API `feat/legal-compliance`
`338c2ea7` on develop `da25fb86`). Every control on **all six** pages under `app/(dashboard)/legal/*` was read in source
(`page.tsx`, `compliance/page.tsx`, `ip/page.tsx`, `templates/page.tsx`, `review/page.tsx`, `requests/page.tsx`,
`layout.tsx`, `hooks/useLegalApi.ts`) and compared with the PRD and with the raw API
(`app/api/v1/endpoints/legal.py`, `app/schemas/legal.py`, `app/services/legal/*`). Slice 1 (13.1, 13.4, 13.5) is compared
against built code; 13.2, 13.3 and 13.6 are compared against the PRD only, since no API exists for them yet.

**The API side WAS exercised live.** `e2e/test_legal.py` ran against a real uvicorn server on an isolated `cofoundaz_e2e`
database migrated from zero to `0106_legal`, with real emails, real invitation acceptance and a real proof upload. All 20
response bodies in `e2e/_captures/legal/` are from that run and are the verbatim source for the FE integration guide.

**The browser walk at 1440 + 375 did NOT happen.** The FE is a pure static mock, so nothing below depends on pixels and the
list stands — but the FE session must do the 1440/375/every-role pass before ✅, and add rows for anything visual it finds.
Rows marked **not verified live** say so explicitly.

Legend: ❌ gap · ◐ partial · ✅ built · Slice: **1** (formation + IP + compliance BE, built) · **2** (advisor requests) ·
**3** (templates + AI review) · **FE-1** (wire the three Slice 1 pages) · **FE** (front-end work on a later slice's pages) ·
Severity: **Sec** > **High** > **Med** > **Low**

## Headline

**The Slice 1 API is built and the front end calls none of it.** `hooks/useLegalApi.ts` is 144 lines of `useState` with
hard-coded arrays — no `fetch`, no API client, no error or loading states. Every tick, row, badge and date on all three pages
comes from that file; every write is a `triggerToast(...)` and nothing persists across a reload. So every data-backed row
below is a gap by construction, exactly as Sales was before FE-A.

Three things are worse than "not wired yet", because they will still be wrong after someone wires them:

- the jurisdiction dropdown offers **four** jurisdictions where the API serves **two**, and sends display names where the API
  takes codes (rows 6 and 7);
- the mock's shapes are not the contract — a squashed `meta` string, `"Was due Jul 10"` display dates, `statusBg` colours
  carried as data (row 3);
- the PRD's `compliance_items.proof_doc_id` says proof is a **Documents** record. Slice 1 stores a storage key on the row
  instead (row 21). That is a deliberate divergence and needs a decision, not a patch.

## Cross-cutting

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 1 | ✅ FE | FE calls no Legal endpoint at all: `useLegalApi.ts` is seeded `useState`, every mutation is a toast, nothing persists | High | FE-1 |
| 2 | ✅ | Role gating built and tested: reader set F + TM + LA on GETs, writer set F + TM on writes, uniform 404 cross-tenant. **Walked live in the browser 2026-11-13** (`legal-fe-walk.md`): founder, team member, legal advisor and mentor at 1440 + 375 | Sec | 1, FE-1 |
| 3 | ✅ FE | Mock shapes are not the API contract: `meta: "CAC · est. 1 day · ₦500"` vs structured `authority`/`est_days`/`est_cost_minor`; `due: "Was due Jul 10"` vs ISO `due_on` + derived `status`; `statusBg`/`dueColor` carried as data | High | FE-1 |
| 4 | ❌ | No legal entry in the sidebar access rules or ⌘K search; no activity-feed visibility rule for `legal.*` | Med | FE-1 |
| 5 | ◐ | Events `legal.compliance.due_soon` and `legal.compliance.overdue` built; `legal.contract.flagged` is Slice 3. **`legal.ip.renewal_due_soon` is NOT in the PRD's events list** — added in Slice 1 (D18), needs ratifying | Low | 1 |

## 13.1 Entity Formation (`/legal`)

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 6 | ✅ FE | Dropdown offers **Nigeria, Kenya, Ghana, Delaware USA**; the API serves **NG** and **US-DE** only. Kenya and Ghana 404 by design (D6). Either the API gains two jurisdictions with real step content, or the FE drops them — see **D-LEG-2** | High | 1, FE-1 |
| 7 | ✅ FE | Dropdown sends display names (`"Nigeria"`, `"Delaware, USA"`); the API takes codes (`NG`, `US-DE`) | High | FE-1 |
| 8 | ✅ L3-D + FE L3-4 | The PRD's **entity summary card** (name, type, reg no., formed date) shown "when complete" cannot be built: there is no `legal_entities` table. The FE's completion card is a congratulation with no entity data in it. **Done:** API #282 (`legal_entities`, `GET/PUT /legal/entity`), FE L3-4 card on `/legal` (F/TM edit, LA reads), walk `legal-s3-foldins-fe-walk.md` | High | 1 |
| 9 | ❌ | PRD asks for **doc links** per step. `FormationStepDef` has no link field, and the FE's "Docs" button is wired to nothing (`onClick` only stops propagation) | Med | 1, FE-1 |
| 10 | ✅ FE | The API returns `disclaimer` plus an `estimates: true` flag; the page renders neither. PRD requires the §1.4 disclaimer to be visible, and the flag exists so no client presents catalog figures as verified fact (D6) | Sec | FE-1 |
| 11 | ✅ | Per-jurisdiction checklist, "mark done" / untick, and progress kept per jurisdiction so switching never wipes ticks (D8) | — | 1 |
| 12 | ✅ FE | Step toggle is optimistic-only and local; no `PATCH /legal/formation/steps/{step_key}`, no failure state | Med | FE-1 |

## 13.4 IP Tracker (`/legal/ip`)

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 13 | ✅ FE | "Add asset" drawer submits to `triggerToast("IP asset added successfully.")` — no `POST`, no validation, no error path | High | FE-1 |
| 14 | ✅ FE | No edit and no delete on a row, though the API has `PATCH` and `DELETE` | Med | FE-1 |
| 15 | ❌ | **PRD 13.4: "renewal date → auto compliance item".** Not built: an IP asset with a `renewal_on` creates no linked compliance item, and nothing defines what happens when that date moves or the asset is deleted — see **D-LEG-3** | High | 1 |
| 16 | ✅ FE | `renewal` is a display string; PRD wants a **"Renews {date}"** chip. API returns ISO `renewal_on` | Low | FE-1 |
| 17 | ◐ | API stores three statuses (`drafting`, `filed`, `registered`) and derives `expired` from `renewal_on` (D9). **The PRD and the mock both list only Filed / Registered / Expired** — `drafting` is a Slice 1 addition, needs ratifying | Low | 1 |

## 13.5 Compliance Calendar (`/legal/compliance`)

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 18 | ✅ FE | **No way to create a filing.** The page has no "Add" control at all, though the API has `POST /legal/compliance-items` | High | FE-1 |
| 19 | ✅ FE | "Mark done" only toasts "Prompting for proof upload…" — no `PATCH`, no upload, no proof | High | FE-1 |
| 20 | ✅ FE | Calendar toggle is a placeholder: the button toasts "Calendar view is not fully supported in this demo" and renders "Calendar view rendering placeholder." PRD requires **list + calendar toggle** | Med | FE-1 |
| 21 | ❌ | **PRD entity is `compliance_items(… proof_doc_id)`** — proof as a Documents record. Slice 1 stores `proof_key` on the row and serves it through its own authenticated route. Divergence, not an oversight — see **D-LEG-4** | High | 1 |
| 22 | ✅ L3-D + FE L3-4 | PRD lists **owner** and **linked docs** on an item; neither exists. `created_by`/`completed_by` are audit stamps, not an assignable owner. **Done:** API #282 (`owner_id`, links, `legal.compliance.assigned`), FE L3-4 owner picker + filter and linked documents drawer | Med | 1, FE-1 |
| 23 | ✅ FE | **Recurrence has no UI.** The API has a `recurrence` enum and drift-free next-occurrence spawning (D16/D24); nothing on the page sets, shows or explains it. VAT and PAYE are monthly in Nigeria, so this is the module's most-used field and it is invisible | High | FE-1 |
| 24 | ✅ | Derived status (`upcoming` / `due_soon` / `overdue` / `done`) is returned on every row, and the mock's four status labels match it exactly. There is deliberately **no** overdue-count endpoint — the FE counts the rows for its banner, which is what it already does (D13) | — | 1 |
| 25 | ✅ FE | Overdue banner copy is "{n} filing overdue. These carry penalties, handle it first." PRD: "**{n} filings overdue. These carry penalties — handle them first.**" No plural handling | Low | FE-1 |
| 26 | ✅ FE | No edit and no delete on a row, though the API has `PATCH` and `DELETE` | Med | FE-1 |

## 13.2 Contract Templates (`/legal/templates`) — Slice 3

No API exists (`GET /legal/templates`, `POST /legal/templates/{id}/generate`) and no `contracts` entity.

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 27 | ✅ | No templates API and no `contracts` table; the gallery renders `TemplateItem` objects seeded in `useLegalApi.ts` | High | 3 **Done: API L3-A (#279) catalogue + FE L3-2 gallery (2026-12-16).** |
| 28 | ✅ | Gallery is a flat `templates.map`. PRD requires it **grouped**: NDAs · Employment & Contractors · Fundraising (SAFE, Convertible Note) · Commercial · IP Assignment | Med | 3, FE **Done FE L3-2: grouped in the API's order; empty groups not drawn (2026-12-16).** |
| 29 | ✅ | PRD's note under the fundraising group — *"Standard instruments only. Anything negotiated belongs with a lawyer."* — is absent (there is no grouping to hang it on) | Sec | FE **Done FE L3-2: the note shown verbatim under Fundraising (2026-12-16).** |
| 30 | ✅ | "Use template" opens a generator modal with party and key-term fields, but the fields are static placeholders, not per-template as the PRD requires ("fields per template") | Med | 3, FE **Done FE L3-2: the generator is built from each template's `form.fields` with auto-fill chips (2026-12-16).** |
| 31 | ✅ | "Generate draft" runs `router.push("/legal/review")`. No job, no document created, no draft passed — the review page simply shows its own hard-coded contract | High | 3, FE **Done: API L3-C generate + FE L3-2 routes to `/legal/review/{id}` with the review queued (2026-12-16).** |
| 32 | ✅ | Card carries `badge`; PRD wants an explicit **jurisdiction tag**, and the generated draft must open in 13.3 "already AI-checked" | Med | 3 **Done FE L3-2: jurisdiction tags on every card; the draft opens in review already queued (2026-12-16).** |

## 13.3 AI Contract Review (`/legal/review`) — Slice 3

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 33 | ✅ | No `POST /legal/review` job, no analysis, no persistence. Findings are three hard-coded cards in the page | High | 3 **Done: API L3-B (#280) review job + FE L3-1 `/legal/review` (2026-12-16).** |
| 34 | ✅ | `fileUploaded` is initialised `true` "for demo", so the PRD's empty state — **"Never sign blind again."** with CTA **"Review a contract"** — can never render | Med | FE **Done FE L3-1: empty state + CTA render when the list is empty (2026-12-16).** |
| 35 | ✅ | Upload only toasts "Contract loaded: {name}. Analyzing…". No file is sent, and there is no "pick from Documents" path, which the PRD requires alongside the drop zone | High | 3, FE **Done FE L3-1: upload sends the file (Documents upload, then `POST /legal/contracts`), plus a Pick from Documents tab (2026-12-16).** |
| 36 | ✅ | Severity chips (**High risk** / **Caution** / **FYI**) match the PRD, but clause ref, plain-language explanation and suggested action are fixed strings | Med | 3 **Done: real findings from API L3-B rendered by FE L3-1 (2026-12-16).** |
| 37 | ✅ | Left pane is a "mock skeleton for document text highlighting" — no `PdfViewer`, no clause highlights | Med | 3, FE **Done FE L3-1: text pane with verified excerpts highlighted + Open original (D-LEG-26: not a PdfViewer) (2026-12-16).** |
| 38 | ✅ | Footer reads a hard-coded "3 findings · 1 high risk"; PRD wants **"{n} findings · {h} high risk."** | Low | FE **Done FE L3-1: footer from the server's counts (2026-12-16).** |
| 39 | ✅ | **"Send to my legal advisor"** toasts; PRD routes it into 13.6. **"Accept & continue to signature"** toasts; PRD routes it into Module 18 e-signatures | Med | 2, 3, FE FE L3-3 2026-12-16: both buttons real (advisor request with AI review; accept with the two D-LEG-27 confirms, scan wait, route to e-signature) |
| 40 | ✅ | Event `legal.contract.flagged` and the notification **"Contract review flagged {n} issues in {doc}"** CTA **"See findings"** are not built | Med | 3 **Done: API L3-B emits it (in-app only); FE L3-1 links it to `/legal/review/{id}` (2026-12-16).** |

## 13.6 Legal Advisor Requests (`/legal/requests`) — Slice 2

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 41 | ✅ API #270 | No `advisor_requests` entity and no CRUD `/legal/advisor-requests`; the list is seeded `AdvisorRequest` objects | High | 2 |
| 42 | ✅ API #270, FE list and detail show subject, document, advisor, status | Mock row is `{title, subtitle, status}`. PRD requires **subject, doc, advisor, status** — there is no doc reference and no advisor on the record at all | High | 2 |
| 43 | ✅ FE: drawer picks a library document or a scanned file plus an advisor and a note | "New request" dialog takes a title and a description. PRD requires **pick doc** + note to advisor; there is no document picker | High | 2, FE |
| 44 | ✅ FE: submit creates the request and opens it | Submit toasts "New advisor request opened." — nothing is created or persisted | High | FE |
| 45 | ✅ API #270, FE: advisor list and detail, comment thread, Upload reviewed draft (a new private file, D-LEG-16 narrowed D-LEG-12) | **No advisor view.** PRD requires the same list scoped to the advisor, plus **"Upload reviewed draft"** creating a new document version (Module 18), plus a comment thread | High | 2 |
| 46 | ✅ FE: "{Advisor} returned {doc} with {n} comments." (1 comment singular, nameless advisor reads Your legal advisor) | Status copy on return — **"{Advisor} returned {doc} with {n} comments."** — is not present; statuses are display strings with baked-in colours | Low | 2, FE |
| 47 | ✅ API #270; FE: both notifications open the request | Notification to LA — **"{Founder} requested your review of {doc}"** — is not built. This is the only PRD notification addressed to a legal advisor | Med | 2 |

### Access-line consequence (cross-cutting, recorded here)

The PRD's access line gives LA **"read/comment Legal module + shared docs, upload reviewed drafts"**. Slice 1 gives LA
read-only with no comment surface and no upload anywhere. Comment and "upload reviewed draft" arrive with 13.6 (Slice 2), so
until then LA's grant on 13.1 / 13.4 / 13.5 is a **partial** implementation of that line, not a complete one.

## Slice 3 design pass (2026-12-16)

Design: `docs/superpowers/specs/2026-12-16-legal-slice3-design.md`. Decisions D-LEG-19 to D-LEG-33 below, **accepted 2026-12-16 (Adebayo: "Accept all")**. API L3-A to L3-D and FE L3-1 to L3-3 merged; FE L3-4 built 2026-12-17 (rows 8, 22). Rows 48 to 59 are tracked per slice in `buildout-status.md`.
Read on API `origin/develop` `7bccb355` (head `0113_legal_advisor_requests`) and FE `develop` `f37c48a`.

### Where rows 27 to 40 land

| Rows | Slice |
|---|---|
| 27 (templates API), 28 (grouping, API half), 30 (fields per template, API half), 32 (jurisdiction tag) | API L3-A |
| 33 (review job), 36 (real findings), 40 (`legal.contract.flagged` + notification) | API L3-B |
| 31 (generate creates a draft and opens it already reviewed), 39 (both hand-offs, API half) | API L3-C |
| 34, 35, 37, 38 and the FE halves of 33, 36 | FE L3-1 (Review) |
| 28, 29, 30, 31, 32 FE halves | FE L3-2 (Templates) |
| 39 FE half | FE L3-3 (Hand-offs) |
| 8 (entity card), 22 (owner + linked docs) | API L3-D + FE L3-4 (fold-ins, D-LEG-31, D-LEG-32) |
| 9, 15, 21 | stay deferred (D-LEG-33) |

### New rows found by the design pass

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 48 | ❌ | The four legal drafts already live in Documents (D-DOC-4) were never read by a lawyer, and slice 3 adds six more. Template text that reads as a contract must not reach production unreviewed (D-LEG-20) | Sec | L3-A |
| 49 | ❌ | Legal template text is Python constants in `template_defs.py`; nobody but a developer can edit it, and there is no check for undeclared `{{placeholders}}` or dashes (D-LEG-19) | Med | L3-A |
| 50 | ❌ | **No DOCX text extraction anywhere in the API.** `python-docx` is used only to write exports; the PRD upload zone takes PDF or DOCX | High | L3-B |
| 51 | ❌ | A scanned PDF has no text layer and there is no OCR. Without a guard the model would review an empty string and report nothing, which reads as "no issues" (D-LEG-23) | Sec | L3-B |
| 52 | ❌ | The model's quoted clause can be invented. A highlight on text the contract does not contain is a false statement about a legal document; excerpts must be verified against the extracted text before storing | Sec | L3-B |
| 53 | ❌ | Contract text is untrusted input to the model (a counterparty controls it). Needs the fenced, "data not instructions" prompt pattern the public survey and deck review use | Sec | L3-B |
| 54 | ❌ | E-signature takes a **clean PDF file** only (`signatures.create_request`). A generated draft is a rich document and must be exported first; the exported PDF starts `scan_status = pending`; an uploaded DOCX cannot be signed at all | High | L3-C, FE L3-3 |
| 55 | ❌ | Slice 1's reader set gives the legal advisor every Legal row. Applied to contracts it would show an advisor every contract and its quoted clauses, which D-LEG-16 deliberately limits to what a request grants (D-LEG-25) | Sec | L3-B |
| 56 | ◐ | PRD entity `contracts(…, review_findings_json, signed_at)`. Design splits findings into `contract_reviews` (a contract is reviewed more than once) and reads signed state from Documents' `SignatureRequest` instead of copying it. Divergence, recorded | Low | L3-B |
| 57 | ❌ | Slice 2: the `POST /legal/advisor-requests` docstring says an unscanned file is a 409; the service returns 422. Fix the docstring | Low | L3-C |
| 58 | ◐ | PRD marks `POST /legal/templates/{id}/generate` as a job. With fixed legal text generation is synchronous; the job is the review queued right after it. Divergence, recorded | Low | L3-C |
| 59 | ❌ | A contract over the model's input size would be truncated silently and the back half (often liability, termination, governing law) never read (D-LEG-24) | Sec | L3-B |

## Product calls (D-LEG)

Each has a proposed default. **The default is what gets built unless told otherwise.**

| ID | Question | Proposed default |
|---|---|---|
| **D-LEG-1** | The PRD access line reads "TM (granted)". Slice 1 gives every team member blanket write on compliance items and IP assets. Is TM write **blanket**, or **per-grant** like Documents? | **Blanket.** It is what the approved spec (D1) says and what shipped: reader set F + TM + LA, writer set F + TM. Per-grant would need a grants table and a Documents-style share model — a slice of its own. **Decided (lead default 2026-11-13, Adebayo may overrule):** blanket F + TM write, as built. |
| **D-LEG-2** | Slice 1 serves **NG** and **US-DE**. The FE dropdown offers Nigeria, Kenya, Ghana and Delaware. How many jurisdictions does Slice 1 really support, and who writes real step content for the rest? | **Two, and the FE drops Kenya and Ghana** until someone supplies real CAC/FIRS-grade content for them. Four honest jurisdictions beat ten with placeholders; nothing that reads as legal advice ships without the §1.4 disclaimer. **Decided (lead default 2026-11-13, Adebayo may overrule):** NG and US-DE only; **the FE drops Kenya and Ghana** from the dropdown. |
| **D-LEG-3** | PRD 13.4: an IP renewal date "→ auto compliance item". Should an IP asset with a `renewal_on` create a linked compliance item? And what happens when the date moves, or the asset is deleted? | **Defer to a later slice.** Slice 1 already notifies on IP renewals directly (`legal.ip.renewal_due_soon`, 14/7/1 days), so the deadline is not missed. Auto-creation needs a link column, a reconciliation rule on date change, and a deletion rule — and would double-notify against the existing reminder. **Decided (lead default 2026-11-13, Adebayo may overrule):** deferred; no auto compliance item from an IP renewal. |
| **D-LEG-4** | PRD entity: `compliance_items(… proof_doc_id)`. Slice 1 stores `proof_key` and serves the file through its own authenticated route, mirroring Finance receipts. Move proof into Documents (Module 18), or keep it on the row? | **Keep it on the row for Slice 1.** It mirrors shipped Finance behaviour (magic-byte sniff, `save_private`, authenticated read) and has no Documents dependency. Moving to `proof_doc_id` later is an additive migration plus a backfill. **Decided (lead default 2026-11-13, Adebayo may overrule):** proof stays on the row (`proof_key`). |
| **D-LEG-5** | The proof download route: Finance's four-route pattern (upload, issue a 5-minute signed link, download, delete), or two routes (upload plus one authenticated GET that streams the file)? | Was open — the signed-link design brings ~12 token-security tests with it (expired, tampered, traversal, wrong key shape, foreign secret, foreign workspace, malformed claim). The direct stream needs role and cross-tenant tests only. This is the one item blocking code. **Decided and BUILT (lead default 2026-11-13, Adebayo may overrule):** one authenticated `GET /legal/compliance-items/{id}/proof` that streams the file (reader roles F + TM + LA; 404 for none or another workspace; 403 for the rest). No signed links. The FE fetches it with the bearer token (`accessTokenForRequest()`) and saves the blob; an `<a href>` cannot send the header. `proof_url` is this route. See `docs/fe-integration-guide-legal.md` §6 in the API repo (API PR #214). |
| **D-LEG-6** | `legal.compliance.overdue` is not in Module 13's events list, but Module 20.2 names "compliance overdue" among the critical alerts locked ON for in-app + email. Should it be in `CRITICAL_TYPES`, and should the `deadlines` inbox filter include the legal events? | **Yes to both.** 20.2 is explicit that compliance overdue is a locked-on critical alert, and a filing deadline is what the `deadlines` filter is for. Currently neither is wired. **Decided and BUILT (lead default 2026-11-13, Adebayo may overrule):** `legal.compliance.overdue` is in `CRITICAL_TYPES` (locked on); all three legal events are in the `deadlines` inbox filter. |
| **D-LEG-7** | The formation catalog's disclaimer is adapted, not the PRD §1.4 text. §1.4 reads "This is AI-assisted guidance…" and **nothing in the catalog is AI-generated** — the steps are hand-written constants. | **Keep the adapted wording.** Quoting §1.4 verbatim would tell the user an AI wrote steps that a human wrote. The adapted text makes the same disclaimer (guidance, not advice; estimates change; involve a professional) without the false claim. **Decided (lead default 2026-11-13, Adebayo may overrule):** keep the adapted disclaimer. |
| **D-LEG-8** | `IpAssetStatus` adds `drafting` to the PRD's Filed / Registered / Expired. | **Keep it.** A trademark being prepared but not yet filed is a real state, and `expired` is derived rather than stored, so the stored set is `drafting / filed / registered`. The FE's add drawer should offer the first two only. **Decided (lead default 2026-11-13, Adebayo may overrule):** keep `drafting`. |
| | | |
| **D-LEG-9** | Who can create an advisor request: founder only, or founder and team member? | **Founder and team member.** It matches slice 1's writer set, and more tellingly it matches `DOCUMENT_ROLES`: `POST /documents/{id}/grants` — granting an outsider access to a document — is already founder + team member. A request is a document share plus a note, so gating it tighter than the share itself would be inconsistent. Carry the same `30/hour` rate limit that grant creation uses, since each request creates a grant. **ACCEPTED 2026-11-18 (Adebayo).** |
| **D-LEG-10** | Can a founder pick any legal advisor in the workspace, or only one who is assigned? | **Any member holding a live `legal_advisor` membership; the request row's `advisor_user_id` IS the assignment.** No "assigned advisor" concept exists on `Membership`, and per-row assignment is the house pattern (`assignee_id` on roadmap milestones and support tickets). The founder picks from `GET /team/members`, which is founder + team member only since #240, so an advisor cannot enumerate the workspace. Validate at create time that the chosen user has a live `legal_advisor` membership here; 422 otherwise. **ACCEPTED 2026-11-18 (Adebayo).** |
| **D-LEG-11** | What can the advisor see: only the attached document and its versions, or anything shared to them? | **Only what the request grants them, via a real `DocumentGrant` with `permission = comment`.** Documents already owns per-person, per-document grants with revocation history and a partial unique index on live grants, and `ShareAccess` is exactly `view \| comment` — which is the PRD access line's "read/comment". Slice 2 should create that grant, not invent a second visibility rule. Revoke it on cancel; keep it after a return, so the founder can still see the advisor's comments. Anything else shared to them separately stays theirs, as today. **ACCEPTED 2026-11-18 (Adebayo).** |
| **D-LEG-12** | Does "Upload reviewed draft" need the founder to accept it, or does it become the current version straight away? | **Straight away, no acceptance step.** `DocumentVersion` is immutable and additive: a new version never destroys the old, and even restore writes *another* new version. A pending-version concept exists nowhere in Documents and would need its own state machine and UI. If the founder disagrees they restore the previous version, which Documents already supports and which leaves an honest audit trail. The request moves to `returned` and the founder is notified. **ACCEPTED 2026-11-18 (Adebayo).** |
| **D-LEG-13** | Are comments on a request one thread per request, or tied to a version? | **One thread per request, reusing the existing `comments` table with `entity_type = "advisor_request"`.** No new table: `Comment` is already generic over any workspace entity and carries mentions, edit, resolve and moderation. It also has an `anchor` field (String(60)), so a version number can be anchored later **without a migration** if per-version threading is ever wanted. Threading per version from day one would split a conversation that is really about one review. **ACCEPTED 2026-11-18 (Adebayo).** |
| **D-LEG-14** | Can a request be cancelled or re-opened, and what happens to its notifications? | **Cancel yes, re-open no.** `cancelled` appears in six status enums in this repo; `reopened` appears in none. Cancelling revokes the document grant and stops further notifications; notifications already delivered stay, because they were true when sent, which is how the rest of the app treats history. Re-opening would need rules for the revoked grant and the stale notifications; a fresh request is cheaper, keeps the audit honest, and the cancelled one stays readable. **ACCEPTED 2026-11-18 (Adebayo).** |
| **D-LEG-15** | **(not in the assignment; raised here because it decides whether row 47 works.)** The house rule dated 2026-11-12 says member emails go only to founder and team member. But row 47 is **"{Founder} requested your review of {doc}", addressed to the legal advisor** — the only PRD notification sent to one, and advisors are typically external people who will not log in daily. Can an advisor be emailed about their own request? | **Needs your answer; I cannot make row 47 reliable without it.** I searched for the rule in code: `email_route` is a per-user preference with no role gate anywhere in the notification layer, so I cannot see it implemented and do not know how narrowly it is meant. Options: **(a) recommended** — the rule is narrower than it reads, and an advisor may be emailed about a request naming them, because an in-app-only notification to an external reviewer makes the feature unreliable; or **(b)** in-app only, in which case the UI copy must tell the founder to chase the advisor themselves, and row 47 should say so. **DECIDED 2026-11-18 (Adebayo): (a).** The 2026-11-12 rule (API #240/#241) is about *showing* a member's e-mail address to other roles, not about *sending* e-mail to a member. The advisor may be e-mailed about a request naming them; that e-mail (and anything the advisor sees) must never show other members' addresses. |
| **D-LEG-16** | Rows 42, 43 and 45 say a request carries "a real Documents reference" and that "Upload reviewed draft creates a new document version". But `DocumentGrant` (per-person access) and `DocumentVersion` (history) exist **only for rich documents** (`documents.id`). An uploaded `DocumentFile` has neither: `document_shares` is the only table that can target a file, and there is **no file version history anywhere in the repo**. So D-LEG-11 and D-LEG-12 hold for a document authored in Cofoundaz, but not for the PDF a counterparty emailed the founder, which is the main thing a founder wants a lawyer to read. What may a request attach, and how does the advisor read it? | **One legal-owned authenticated read, covering both kinds.** `GET /legal/advisor-requests/{id}/document` checks the request and streams the attached rich document or file, mirroring the shape you accepted in D-LEG-5 for proof of filing. The request row carries nullable `document_id` and `file_id` with a CHECK that exactly one is set, exactly as `document_shares` already solves the same problem. No grant row and no share token: the access exists because the request does, and ends when the request is cancelled, so there is nothing to revoke. Because the legal serializer owns the whole response, D-LEG-15's "never show other members' addresses" is guaranteed by construction rather than by review. The reviewed draft (row 45) is then a **new `DocumentVersion`** for a rich document, which is D-LEG-12 unchanged, and a **new `DocumentFile` linked to the request** for an uploaded one, because file versions do not exist. This **narrows** D-LEG-11 rather than contradicting it: `DocumentGrant` stays correct for rich documents if you prefer it, but one route covers both. Alternatives: **(a)** rich documents only, honouring D-LEG-11 and D-LEG-12 exactly, at the cost that a founder cannot send a PDF for review; **(b)** files via `document_shares`, which works but issues a tokenised link to someone who already has an account in the workspace. **ACCEPTED 2026-11-19 (Adebayo), with two lead conditions:** (1) the read route answers only the request's own advisor holding a live `legal_advisor` membership in this workspace (founder/TM writers per D-LEG-9 may read too), and 404s for anyone else, for a foreign workspace and once the request is cancelled; (2) an uploaded reviewed draft goes through the same upload path as every other file (size cap, magic-byte sniff, private storage, `scan_status`), and D-LEG-18 applies to it too. |
| **D-LEG-17** | PRD 13.6 lists the statuses Requested / In review / Returned. Nothing says what moves a request into **In review**. | **The advisor's first comment.** It needs no new endpoint and no new control (row 45 gives the advisor an upload and a thread, and nothing else), and the status then records that the advisor actually engaged rather than merely opened the request. Alternatives: **(a)** flip it on the advisor's first read, which also needs no control but marks a request reviewed on a stray click and cannot be undone; **(b)** an explicit "Start review" action, which is honest but adds front-end surface nobody has designed. **ACCEPTED 2026-11-19 (Adebayo).** |
| **D-LEG-18** | A `DocumentFile` must be `scan_status = clean` before it may be downloaded, shared or signed; that is enforced in four places today, and `signatures.py` explicitly handles a file **blocked after the request went out**. What should an advisor request do about an attachment that is not clean? | **Refuse at both ends.** Creating a request against a file that is not `clean` is a **422** naming the reason, so the founder finds out immediately instead of the advisor meeting a dead link. The read route **re-checks on every call** and 404s if the file has stopped being clean since, matching how signatures treats a file blocked after the fact. The request itself stays open, so the founder can see why and attach something else. Rich documents are not scanned, so this applies to file attachments only. **ACCEPTED 2026-11-19 (Adebayo).** |
| | | |
| **D-LEG-19** | How is the template catalogue authored? | **Markdown files in the repo (`content/legal_templates/*.md`, front matter for fields and metadata, `##` per section), loaded into the existing Documents template registry.** One engine for Documents and Legal, text a lawyer can edit without Python, and the Academy loader pattern (every problem listed, dashes rejected) already exists. Alternatives: keep Python constants (developer-only edits), or a DB table with an admin editor (a slice of its own). **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-20** | Which templates ship, and can unreviewed legal text reach production? | **Six new drafts (Mutual NDA, Employment offer letter, Convertible note, Simple services agreement, Founder IP assignment, Contractor IP assignment) plus the four already in Documents. A template marked `review_status: draft` is served only where `LEGAL_DRAFT_TEMPLATES_VISIBLE=true` (local, staging) until a named lawyer has read it; the four live ones are grandfathered.** Why: a contract template is the one place where the product itself writes legal text, and D-DOC-4 already flagged that the live ones need a lawyer. **Needs from you:** who reviews the text, and whether the four live ones should be hidden too until then. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** The reviewing lawyer is **not named yet**, so the six new drafts stay staging-only (`LEGAL_DRAFT_TEMPLATES_VISIBLE` off in production) until one is named and has read them. |
| **D-LEG-21** | The Documents Templates gallery and the Legal gallery would overlap. Show the legal templates in both? | **Yes, one registry, two views.** Documents keeps listing every Legal-category template; Legal shows the nine that fit the PRD's five groups. The Founder agreement has no PRD group and stays in Documents only, with a "More legal drafts in Documents" link at the foot of the Legal gallery. Why: two catalogues would drift. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-22** | The PRD says a generated draft opens "already AI-checked". Run a review automatically on Generate? | **Yes, one review queued per generate.** It is the PRD's promise and costs about 4k tokens for an NDA. Over the daily AI budget the draft is still created and the review shows "Run review" later. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-23** | What can be reviewed? | **PDF and DOCX uploads (through Documents) and documents already in Documents. No OCR:** a PDF with almost no text is refused with "We could not read any text in this PDF. It may be a scan." Why: reviewing an empty scan would return no findings, which a founder reads as "all clear". **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-24** | What happens to a very long contract? | **Refuse over 48,000 characters (about 25 to 30 pages), never truncate.** Why: the clauses that hurt (liability, termination, governing law) sit at the end, and a silent half-review is worse than none. Alternative: review in chunks, which multiplies cost and needs a merge step. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-25** | What does a legal advisor see of contracts and findings? | **Only contracts attached to an advisor request naming them, through that request.** Why: findings quote the contract, and D-LEG-16 already limits an advisor to the document a request grants. Alternative: the whole Legal reader set (F, TM, LA) sees every contract, which is simpler but shows an outside advisor contracts nobody sent them. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-26** | The PRD asks for a `PdfViewer` with clause highlights. Build coordinate highlighting? | **No for v1: a text pane of the extracted contract with the quoted clauses highlighted, plus "Open original".** pypdf gives text, not positions, and the text pane also works for DOCX and drafts. PDF coordinates are a follow-up if founders ask. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-27** | "Accept & continue to signature" on a contract with high-risk findings: allow it? | **Allow it after an explicit confirmation**, enforced by the API (`acknowledge_high_risk`), copy "This contract has {h} high risk findings. Continue to signature anyway?" Why: it is the founder's call, but not one they should make with a single click. A DOCX cannot be signed (e-signature takes PDF only) and gets "Export it as PDF and upload that copy." **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-28** | When does `legal.contract.flagged` fire, and to whom? | **When a review finishes with at least one high or caution finding; founder and team member; in-app, email off by default; not a critical alert.** The PRD copy "Contract review flagged {n} issues in {doc}" with "See findings". The advisor hears through slice 2 instead. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-29** | Disclaimer and legal-risk copy for AI review. | **Adapted §1.4, shown under every review:** "This is AI-assisted guidance, not legal advice. Cofoundaz is not a law firm, and this review can miss things. For anything non-standard, involve a licensed lawyer before you sign." Zero findings: "No issues flagged. That does not mean this contract is safe to sign: the review only covers what it can read, and it is not a lawyer." Drafts keep the D-DOC-4 banner; the Fundraising note is the PRD's verbatim. Why: §1.4 points to the hidden Marketplace and carries a dash; the meaning is kept. The model is also told never to say a contract is safe to sign. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-30** | "Send to my legal advisor": reuse the slice 2 endpoint from the FE, or a Legal-owned route? | **A Legal-owned `POST /legal/contracts/{id}/send-to-advisor` that calls slice 2's `create_request` in-process** and links the request to the contract. Every slice 2 rule (advisor membership, clean file, rate limit, LA email per D-LEG-15) holds unchanged, and the link is what lets the advisor see the AI findings (D-LEG-25). **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-31** | Fold the entity summary card (row 8) into slice 3? | **Yes (API L3-D, FE L3-4).** A small `legal_entities` table and `GET/PUT /legal/entity`; it also feeds template auto-fill (company name, reg no., jurisdiction), which is why it fits here. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-32** | Fold compliance owner and linked docs (row 22) into slice 3? | **Yes (API L3-D, FE L3-4).** `owner_id` (a live founder or team member) and a links table to documents or files; due and overdue reminders also go to the owner. Small, independent, and runs in parallel with the contract work. **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |
| **D-LEG-33** | And the other slice 1 leftovers: IP renewal to compliance item (row 15), proof as a Documents record (row 21), doc links per formation step (row 9)? | **Leave all three deferred.** D-LEG-3 and D-LEG-4 still hold as decided, the linked-docs table in D-LEG-32 covers attaching a document to a filing, and row 9 needs real per-jurisdiction links (content, not code). **ACCEPTED 2026-12-16 (Adebayo: "Accept all").** |

## Blocked (on Adebayo, not code)

- Nothing blocks Slice 1 code now. D-LEG-1..8 are answered as lead defaults dated 2026-11-13 (Adebayo may overrule); D-LEG-5 and D-LEG-6 are built in API PR #214.
- **Live e2e captures: done, no longer blocked.** `e2e/test_legal.py` ran live on the Windows host and
  `docs/fe-integration-guide-legal.md` carries 20 real bodies, verified byte-identical to
  `e2e/_captures/legal/`. `scripts/e2e_run.sh` itself still cannot run here (it needs `docker compose` **and**
  `poetry`, which sit on opposite sides of the container wall); boot uvicorn inside `cfz-test` instead, as the
  slice-1 SOP records.
- **D-LEG-9..15 answered 2026-11-18** (9-14 accepted as recommended; 15 = (a)). Nothing blocks slice 2 code.
- **Slice 3: D-LEG-19..33 ACCEPTED 2026-12-16 (Adebayo: "Accept all"), all as recommended.** Nothing blocks slice 3 code. Still open: the name of the lawyer who reviews template text (D-LEG-20); until then the six new drafts stay staging-only.

## Deferred follow-ups

- `legal_entities` + the entity summary card (row 8) — needs a table, a migration and an FE card.
- IP renewal → linked compliance item (row 15, D-LEG-3).
- Owner and linked docs on compliance items (row 22).
- Proof as a Documents record (row 21, D-LEG-4) — additive migration plus backfill if adopted.
- LA comment surface (13.6) — arrives with Slice 2.
- Scheduler follow-ups raised in PR review: a batch cap plus a `ScheduledRun` anti-join on `_due_compliance`; deleting the
  stored proof **after** the DB commit rather than before. **Done at merge:** the claim `scope_key` now carries the date
  (`{id}:{due_on}` and `{id}:{renewal_on}`), so a moved due date re-arms its reminders and an annual IP renewal fires every
  year instead of once ever.

## FE status (Legal FE pass, 2026-11-13, branch `feature/legal-fe`)

Slice 1 pages are wired to the real API and walked live (`legal-fe-walk.md`, SOP `docs/sop/legal-fe-pass.md`).

| Rows | FE status |
|---|---|
| 1, 3, 6, 7, 10, 12, 13, 14, 16, 18, 19, 20, 23, 25, 26 | ✅ FE done and walked live |
| 2 | ✅ walked live as four roles |
| 4 | ◐ The sidebar access rule for `/legal` already existed (F, TM, LA). **The sidebar entry stays hidden** (decision 2026-11-05: "hidden until they are real"), so the pages open by URL and by notification link only. Needs Adebayo's word. ⌘K search and the `legal.*` activity visibility are API rows, not built |
| 5 | ◐ Notification deep links done: `legal.compliance.*` opens `/legal/compliance?item={id}` and `legal.ip.renewal_due_soon` opens `/legal/ip?asset={id}`, the row is highlighted. Unit-tested; no live reminder fired (worker not run) |
| 8, 15, 21, 22 | ❌ BE, unchanged. The FE shows no entity card, no auto compliance item, no owner or linked docs |
| 9 | ❌ BE (no doc link field). The mock's dead "Docs" button was removed rather than left unwired |
| 17 | ✅ FE: the add drawer offers drafting and filed; edit offers all three; `expired` is derived and never offered |
| 41 to 47 | ✅ **Advisor requests FE shipped** (`feature/legal-advisor-requests-fe`, SOP `docs/sop/2026-12-15-legal-advisor-requests-fe.md`, walk `legal-advisor-requests-fe-walk.md`). Tab restored at `/legal/requests`, detail at `/legal/requests/{id}` |
| 27 to 40 | Templates and Contract review have no API (slice 3). **Tabs removed and the two routes redirect to `/legal`.** Rows stay ❌ BE; the FE rows (28, 29, 34, 38, 43, 44, 46 and the FE halves of 30, 31, 35, 37, 39) cannot be built without the API. Product call for the lead: keep them hidden until slice 2 and 3 ship |
| 33 to 38, 40 | ✅ **Contract review FE shipped** (FE L3-1, `feature/legal-s3-review-fe`, SOP `docs/sop/2026-12-16-legal-s3-review-fe.md`, walk `legal-s3-review-fe-walk.md`). Tab restored at `/legal/review`, review at `/legal/review/{id}`. Templates (27 to 32) and row 39 follow in FE L3-2 and L3-3 |
| 27 to 32 | ✅ **Templates FE shipped** (FE L3-2, `feature/legal-s3-templates-fe`, SOP `docs/sop/2026-12-16-legal-s3-templates-fe.md`, walk `legal-s3-templates-fe-walk.md`). Tab restored at `/legal/templates` |
