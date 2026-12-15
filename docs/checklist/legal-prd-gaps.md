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
| 8 | ❌ | The PRD's **entity summary card** (name, type, reg no., formed date) shown "when complete" cannot be built: there is no `legal_entities` table. The FE's completion card is a congratulation with no entity data in it | High | 1 |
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
| 22 | ❌ | PRD lists **owner** and **linked docs** on an item; neither exists. `created_by`/`completed_by` are audit stamps, not an assignable owner | Med | 1, FE-1 |
| 23 | ✅ FE | **Recurrence has no UI.** The API has a `recurrence` enum and drift-free next-occurrence spawning (D16/D24); nothing on the page sets, shows or explains it. VAT and PAYE are monthly in Nigeria, so this is the module's most-used field and it is invisible | High | FE-1 |
| 24 | ✅ | Derived status (`upcoming` / `due_soon` / `overdue` / `done`) is returned on every row, and the mock's four status labels match it exactly. There is deliberately **no** overdue-count endpoint — the FE counts the rows for its banner, which is what it already does (D13) | — | 1 |
| 25 | ✅ FE | Overdue banner copy is "{n} filing overdue. These carry penalties, handle it first." PRD: "**{n} filings overdue. These carry penalties — handle them first.**" No plural handling | Low | FE-1 |
| 26 | ✅ FE | No edit and no delete on a row, though the API has `PATCH` and `DELETE` | Med | FE-1 |

## 13.2 Contract Templates (`/legal/templates`) — Slice 3

No API exists (`GET /legal/templates`, `POST /legal/templates/{id}/generate`) and no `contracts` entity.

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 27 | ❌ | No templates API and no `contracts` table; the gallery renders `TemplateItem` objects seeded in `useLegalApi.ts` | High | 3 |
| 28 | ❌ | Gallery is a flat `templates.map`. PRD requires it **grouped**: NDAs · Employment & Contractors · Fundraising (SAFE, Convertible Note) · Commercial · IP Assignment | Med | 3, FE |
| 29 | ❌ | PRD's note under the fundraising group — *"Standard instruments only. Anything negotiated belongs with a lawyer."* — is absent (there is no grouping to hang it on) | Sec | FE |
| 30 | ◐ | "Use template" opens a generator modal with party and key-term fields, but the fields are static placeholders, not per-template as the PRD requires ("fields per template") | Med | 3, FE |
| 31 | ❌ | "Generate draft" runs `router.push("/legal/review")`. No job, no document created, no draft passed — the review page simply shows its own hard-coded contract | High | 3, FE |
| 32 | ❌ | Card carries `badge`; PRD wants an explicit **jurisdiction tag**, and the generated draft must open in 13.3 "already AI-checked" | Med | 3 |

## 13.3 AI Contract Review (`/legal/review`) — Slice 3

| # | Status | Gap | Sev | Slice |
|---|---|---|---|---|
| 33 | ❌ | No `POST /legal/review` job, no analysis, no persistence. Findings are three hard-coded cards in the page | High | 3 |
| 34 | ❌ | `fileUploaded` is initialised `true` "for demo", so the PRD's empty state — **"Never sign blind again."** with CTA **"Review a contract"** — can never render | Med | FE |
| 35 | ❌ | Upload only toasts "Contract loaded: {name}. Analyzing…". No file is sent, and there is no "pick from Documents" path, which the PRD requires alongside the drop zone | High | 3, FE |
| 36 | ◐ | Severity chips (**High risk** / **Caution** / **FYI**) match the PRD, but clause ref, plain-language explanation and suggested action are fixed strings | Med | 3 |
| 37 | ❌ | Left pane is a "mock skeleton for document text highlighting" — no `PdfViewer`, no clause highlights | Med | 3, FE |
| 38 | ❌ | Footer reads a hard-coded "3 findings · 1 high risk"; PRD wants **"{n} findings · {h} high risk."** | Low | FE |
| 39 | ❌ | **"Send to my legal advisor"** toasts; PRD routes it into 13.6. **"Accept & continue to signature"** toasts; PRD routes it into Module 18 e-signatures | Med | 2, 3, FE |
| 40 | ❌ | Event `legal.contract.flagged` and the notification **"Contract review flagged {n} issues in {doc}"** CTA **"See findings"** are not built | Med | 3 |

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

## Blocked (on Adebayo, not code)

- Nothing blocks Slice 1 code now. D-LEG-1..8 are answered as lead defaults dated 2026-11-13 (Adebayo may overrule); D-LEG-5 and D-LEG-6 are built in API PR #214.
- **Live e2e captures: done, no longer blocked.** `e2e/test_legal.py` ran live on the Windows host and
  `docs/fe-integration-guide-legal.md` carries 20 real bodies, verified byte-identical to
  `e2e/_captures/legal/`. `scripts/e2e_run.sh` itself still cannot run here (it needs `docker compose` **and**
  `poetry`, which sit on opposite sides of the container wall); boot uvicorn inside `cfz-test` instead, as the
  slice-1 SOP records.
- **D-LEG-9..15 answered 2026-11-18** (9-14 accepted as recommended; 15 = (a)). Nothing blocks slice 2 code.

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
