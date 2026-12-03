# Idea Clarity (Idea Coach + Idea Brief): design

Date: 2026-12-02. Status: **DESIGN, D-IDEA-1..8 ACCEPTED by Adebayo 2026-12-03.** Every recommendation below is the
accepted decision; the questions, options and costs are in `docs/checklist/idea-clarity-plan.md`. Docs only: no app code
has been written for this. Read against API `origin/develop` `46da1b7d` and FE `origin/develop` `d1e8164`.

Not a PRD module: the PRD has no idea-clarity surface. This answers the first real-user feedback (2026-12-02, two early
users):

- "The AI just goes to the next thing; I expected it to help me clear my thoughts on my business idea in the same context."
- "For those not clear about their idea, what system helps them get clarity before proceeding to the next stage?"

A quick prompt fix to the AI Co-Founder chat (more clarifying questions, the full idea in its context) is in flight in a
separate session. This design takes that as given and is the fuller answer.

## 1. Problem, in the founder's terms

"I have an idea but I can't yet say clearly who it's for, what pain it solves, or why they'd pick me. Help me think it
through, one question at a time, and write it down as we go, before you send me off to validate or build."

What the product does today (confirmed in code):

| Step | What happens | Why it fails an unclear founder |
|---|---|---|
| Onboarding (`ui/onboarding/onboarding-wizard.tsx`, API `app/services/onboarding/`) | 6 steps: profile, startup name + one-line description, industry/model/stage, goals + free-text notes, invite, assessment. `complete_onboarding` then calls `generate_roadmap` at once | The idea is one line plus optional notes. Nothing asks a follow-up. The stage is self-picked |
| Roadmap (`app/services/roadmap/templates.py`) | A static template per stage | An "idea" founder gets the same plan whether the idea is sharp or vague |
| AI Co-Founder chat (`app/services/ai_cofounder/`) | The only multi-turn AI. Orchestrator routes each message to one of 4 agents (Strategist, Finance, Legal, Mentor) | The shared persona said "ask a clarifying question only when it is essential" and the Strategist must give "a recommendation and the first concrete step". The idea reaches it capped at 160 chars (`context.py` `_CAP`). Each message can be routed to a different agent, so a thinking-out-loud thread gets bounced around |
| Business Builder canvases, Validation Hub | One-shot AI jobs (fill a block, write a script, synthesise) | They assume the founder already knows the customer and the assumptions |
| Stage | Never advances on its own | Nothing marks "the idea is now clear enough to test" |

There is no clarity coach, no clarity indicator and no gate anywhere.

## 2. The user journey (where a founder meets the coach)

```
Onboarding done ──► [Offer] "Get your idea clear first (about 10 min)"  ──► Idea Coach (split view)
   (stage idea or       [Start with the coach]  [Skip to my dashboard]            │
    validation, or                                                                │ fills the
    a short idea)                                                                 ▼
Dashboard ──► "Idea clarity: 3 of 6 clear" card ───────────────────────────► Idea Brief (always editable)
Business Builder ──► first tab "Idea Brief" ──────────────────────────────────┤
Validation Hub ──► banner "2 areas of your idea are still rough" (never blocks) ┤
AI Co-Founder chat ──► Strategist offers "Open the Idea Coach" when the idea    │
                       is vague; every agent reads the brief                    │
                                                                                ▼
                         "Send to Lean Canvas" · "Add to Validation" · "Suggest moving to Validation stage"
```

Per D-IDEA-1 (recommended): the post-onboarding offer appears only for workspaces whose stage is `idea` or
`validation`, or whose one-liner is under 12 words. Everyone else meets the coach through the dashboard card, the
Business Builder tab, the Validation banner and the chat. Existing workspaces get a brief seeded from their onboarding
answers and see the dashboard card once (dismissable).

## 3. The coach

### 3.1 What it does

The **Idea Coach** works through six areas, in this order, **one question per reply**:

| # | Area (`key`) | The question it is trying to answer | "Clear" looks like |
|---|---|---|---|
| 1 | Problem (`problem`) | What painful, frequent problem exists, and what happens today when someone hits it? | A specific situation and its cost (time, money, risk), not "people struggle with X" |
| 2 | Customer (`customer`) | Who exactly has it, and who pays? | A segment you could find and talk to this week (who, where, how many), payer named if different |
| 3 | Solution (`solution`) | What you will offer, and the core promise | One sentence a customer would repeat; what it does first, not every feature |
| 4 | Alternatives (`alternatives`) | What they use now (competitors, workarounds, doing nothing) and why yours is better | At least two named alternatives, including the workaround, and the reason to switch |
| 5 | Why now (`why_now`) | What changed that makes this possible or urgent now, and why you | A concrete change (regulation, price, behaviour, technology) and the founder's edge |
| 6 | Riskiest assumption (`riskiest_assumption`) | Which belief, if wrong, kills the idea, and how you'd test it cheaply | One falsifiable statement plus a first test |

Behaviour rules (the coach prompt, `agent.idea_coach@v1`):

- **One question at a time.** Each reply is at most about 120 words: one line reflecting back what it heard ("So far: …"),
  then exactly one question aimed at the weakest area in agenda order.
- **Push on vague answers** with a concrete local example ("Do you mean market traders in Lagos who restock weekly, or
  any small retailer?") instead of accepting them and moving on.
- **Never jumps ahead.** No roadmap advice, task lists or "next steps" until every area is at least *rough*; it never
  proposes actions (`actions=()`).
- **Stays in context.** An off-topic question ("How do I register with CAC?") gets a one or two line answer plus "your
  Legal Assistant can go deeper in chat", then the coach returns to the open question. It is never routed away.
- **The founder can steer.** Area chips in the UI ("Talk about: Customer") send the next message with a `focus` hint;
  the coach switches to that area.
- **Ends with a summary.** When all six are *clear* (or the founder says "that's enough"), it summarises the brief and
  points to the next step: "Test your riskiest assumption in Validation".
- Plain English, the founder's tone setting (`ai_preferences.tone_instruction`), local examples, naira, no em dashes
  (the existing #142 rule for LLM output).

### 3.2 Shape: a 5th, pinned-only agent on the existing chat machinery (not its own flow, not routable)

**Decision (design, lead's call; tell Adebayo if you disagree):** the coach is a fifth entry in `AGENTS`
(`key="idea_coach"`, `topic="idea"`, `sections=("profile", "brief", "assessment", "canvas")`, `actions=()`), reachable
**only** through a conversation pinned to it (`ai_conversations.pinned_agent_key = "idea_coach"`). The router never
picks it and never routes away from it.

Why this shape:

| Option | Verdict |
|---|---|
| Its own flow (new tables, job, poll, cancel) | Rejected. Duplicates what slice 1-3 of the AI Co-Founder already proved and Opus-reviewed: the `ai.cofounder.reply` job, `metered_complete` budget pre-flight, the commit-before-call and conditional final write, Cancel, `REPLY_IN_PROGRESS` 409, history caps, moderation, conversation privacy, archive/Delete forever |
| A routable 5th agent | Rejected. The orchestrator re-decides per message, which is exactly the "goes to the next thing" complaint: a message about pricing in the middle of clarifying would jump to Finance |
| **Pinned-only 5th agent (recommended)** | Reuses everything above; one new output block (`<brief>`) and one new context section (`brief`). The conversation is private to its creator like every AI chat; the **brief** it writes is shared |

What is new on top of the chat machinery:

1. **A `<brief>` block** at the end of each coach reply, parsed exactly like `actions.py` parses `<actions>`: JSON,
   allow-listed keys, size caps (600 chars per area, 5 assumptions of 200 chars), never raises (it runs after the paid
   call), stripped from the text the founder sees. It carries, per area discussed: a proposed wording, a `level`
   (`missing` | `rough` | `clear`) and a one-line `missing` hint ("Name who pays"); plus up to 5 candidate assumptions.
2. **Applying it** in the same conditional UPDATE that stores the reply (the orchestrator's "nothing can raise after the
   model returns" rule): each area update becomes a new brief version. Per D-IDEA-4 (recommended): the coach writes
   straight into the brief (that is the "living" part), except an area a person edited after the coach last wrote it:
   there the coach's wording is stored as a **suggestion** with Accept / Dismiss, never overwriting human text.
3. **A canned opener.** `POST /idea-brief/coach` creates (or resumes) the founder's coach conversation with a stored
   first assistant message built from the brief, no model call: "Let's get your idea clear. I'll ask one thing at a
   time. First, the problem: {seeded one-liner}. Who hits this problem, and what happens today when they do?" This is
   a narrow exception to D-AI-8 (no empty conversations): the conversation is never empty and there is at most one
   active coach conversation per user per workspace.
4. **Smaller history.** The brief carries the state, so the coach keeps the last 8 turns (not 20). Cuts input cost by
   about half on long sessions.

### 3.3 The clarity indicator

Per D-IDEA-3 (recommended): **three levels per area, no numeric score.** `Missing` (grey), `Rough` (amber),
`Clear` (green), each with the coach's one-line "what's missing". Headline: **"Idea clarity: 4 of 6 clear"**.

How a level is set:

- The coach proposes the level in its `<brief>` block (no extra model call).
- Code applies floors the model cannot override: empty text is `missing`; under 12 words is at most `rough`;
  `alternatives` needs at least two named items to be `clear`; `riskiest_assumption` needs a statement and a test.
- A person's edit keeps the old level but marks the area "edited since last check". **"Re-check my brief"** runs one
  metered job (`idea.brief.assess`, about 3k tokens) that re-grades all six areas without chatting.

Where it shows: the brief page, the coach's side panel, the dashboard card, the Validation banner, and (read-only) the
`brief` context the agents get.

It **nudges, never blocks.** Validation Hub shows a dismissable banner while fewer than 4 areas are clear or the
riskiest assumption is not clear: "Your idea brief has 2 rough areas: Customer, Alternatives. Validation works best when
you know who you're testing with." [Clarify with the coach] [Continue to Validation]. Dismissed per user for 7 days.

### 3.4 The Idea Brief (living, editable, saved to the workspace)

One brief per workspace. Six area cards (text, level, hint, last edited by/when, "Coach suggests…" when pending),
candidate assumptions, and a version history (mirrors D-BB-1: a snapshot per save, cap 50, preview + restore).

Seeded lazily on first read from onboarding, no model call: `problem` ← one-liner + notes; `customer` ← empty (or the
business model's label as a hint); `solution` ← empty; levels from the floors (so almost always `rough` / `missing`).

### 3.5 What the brief feeds

| Consumer | How | Rule |
|---|---|---|
| AI Co-Founder chat | New `brief` context section, added to all four agents' `sections`; up to about 1,200 chars, each area clipped and escaped like every other section, fenced as untrusted data | Read with the brief's read roles (§5). This supersedes the 160-char one-liner as the source of the idea once it exists |
| Business Builder | **"Send to Lean Canvas"** / **"Send to Business Model Canvas"** (confirm-first, append-only like D-BB-4, creates a canvas version per D-BB-1) | `problem` → Lean `problem`; `customer` → `customer_segments`; `solution` → Lean `solution` + `unique_value_proposition`; `alternatives` → Lean `unfair_advantage` is **not** touched (only the founder knows it); BMC gets `customer_segments` + `value_propositions`. Repeat of the same text = 409 |
| Validation Hub | **"Add to Validation"** creates `Assumption` rows: the riskiest assumption with `risk=high`, the candidates with `risk=medium`, `status=untested`; de-duplicated by normalised statement (409 when all already exist) | Founder picks which candidates in a checklist before confirming |
| Stage + roadmap | Per D-IDEA-6 (recommended): when the brief first reaches 6/6 clear (or 5/6 with the riskiest assumption clear) and stage is `idea`, the founder sees **"Move to the Validation stage?"**; on yes, stage changes and the existing roadmap replan is *offered*, not run | Never automatic |
| Today's Mission (later) | While the brief is under 4/6 clear, mission may include "Clarify your {weakest area} (10 min)", deep-linking to the coach | Slice C, behind the existing mission generator; no new model call |

Per D-IDEA-5 (recommended): every feed is an explicit push the founder confirms. No live sync: canvases and assumptions
are edited on their own afterwards, and a live sync would overwrite that work.

## 4. Data model sketch (API slice A unless noted)

```
idea_briefs                                    -- one per workspace
  id uuid pk, startup_id uuid unique fk startups on delete cascade
  areas jsonb not null      -- {problem: {text, level, missing, source: founder|coach|onboarding,
                            --   updated_by, updated_at, coach_written_at, suggested_text?, suggested_at?}, ...}
  assumptions jsonb not null default '[]'   -- <= 5 {statement, risk}
  version int not null default 1           -- optimistic concurrency on PATCH (409 BRIEF_VERSION_CONFLICT)
  clear_count smallint not null default 0   -- derived on every write, for cheap dashboard/validation reads
  first_all_clear_at timestamptz null       -- drives the stage suggestion once
  coach_free_tokens_used int not null default 0   -- slice B, only if D-IDEA-7 (b)
  created_at, updated_at

idea_brief_versions                            -- D-BB-1 pattern, cap 50 per brief (oldest pruned)
  id uuid pk, brief_id fk on delete cascade, version int, areas jsonb, assumptions jsonb,
  actor_kind (founder | team_member | coach | restore), actor_user_id null, created_at
  unique (brief_id, version)
```

Areas are a **code registry** (`app/services/idea_brief/areas.py`, like `CANVAS_BLOCKS`), so the six keys, labels,
questions and floors live in one place and a seventh area (D-IDEA-8) is a code change, not a migration.

Coach conversations need **no schema change**: `ai_conversations.pinned_agent_key = 'idea_coach'`, topic `idea`. They
show in AI History under an "Idea" topic chip and resume from the brief page.

## 5. Roles (follow the hub pattern)

Single-sourced in `enums.py`, like the other hubs:

| Set | Roles (recommended, D-IDEA-2) | Covers |
|---|---|---|
| `IDEA_BRIEF_READ_ROLES` | every member (same as Business Builder canvases, `require_workspace`) | `GET /idea-brief`, versions, the dashboard card, the `brief` chat section (still only for chat roles) |
| `IDEA_BRIEF_WRITE_ROLES` | founder, team member (same as canvas `_editor`) | PATCH, restore, accept/dismiss suggestion, re-check, push to canvas / Validation |
| Coach | founder, team member (the AI chat roles) | `POST /idea-brief/coach` and posting into the coach conversation; the conversation is private to its creator (existing rule) |
| Stage change | founder only (it changes the roadmap offer) | `POST /idea-brief/stage-suggestion/accept` |

Why every member may read: anything in the brief can be pushed into a canvas, and canvases are already readable by
every member; a stricter brief would be inconsistent, not safer. Mentors and business consultants are exactly who a
founder wants reading it. Author names follow the house rule (no emails to non-F/TM roles).

## 6. Endpoints

All under `/api/v1`, workspace from the usual header, envelope `{data, error}` as everywhere.

| Method + path | Who | What | Notes |
|---|---|---|---|
| `GET /idea-brief` | read roles | Brief, six areas in order, levels, `clear_count`, `version`, pending suggestions, `coach_conversation_id` for the caller (null if none) | Seeds on first read (no model call) |
| `PATCH /idea-brief` | write roles | `{version, areas: {customer: {text}}, assumptions?}` | 409 `BRIEF_VERSION_CONFLICT` on a stale version; text stripped, cap 1,000 chars, whitespace-only = clear the area |
| `GET /idea-brief/versions`, `GET …/versions/{v}`, `POST …/versions/{v}/restore` | read / read / write | D-BB-1 pattern | Restore is a new version (`actor_kind=restore`) |
| `POST /idea-brief/areas/{key}/suggestion/{accept\|dismiss}` | write roles | Resolve the coach's pending wording | 404 when none pending |
| `POST /idea-brief/recheck` | write roles | 202, job `idea.brief.assess` | Budget pre-flight like every AI job; 409 while one is running |
| `POST /idea-brief/coach` | F, TM | Start or resume the caller's coach conversation (canned opener on create) | 200 resume / 201 create, returns the conversation in the AI chat shape |
| existing `POST /ai/conversations/{id}/messages` | F, TM (creator) | Founder's answer; new optional `focus` (one of the six keys) for coach conversations | 202 + poll, Cancel, 409 `REPLY_IN_PROGRESS`, all unchanged |
| `POST /idea-brief/push/canvas` | write roles | `{canvas_type: lean \| business_model}` append per §3.5 | 409 when nothing new to append (slice C) |
| `POST /idea-brief/push/assumptions` | write roles | `{statements: [...]}` from the brief's candidates → `Assumption` rows | 409 when all exist (slice C) |
| `POST /idea-brief/stage-suggestion/{accept\|dismiss}` | founder | Per D-IDEA-6 | slice C |

Events (`app/platform/events.py`): `idea_brief.updated` (Analytics), `idea_brief.all_clear` (first time only; drives the
stage suggestion and an in-app notification "Your idea brief is clear. Ready to test it?", founders + team members).

The Validation overview (`GET /validation/overview`) and dashboard summary gain a small `idea_clarity: {clear_count,
rough_keys}` field so the banner and card need no extra request.

## 7. AI budget impact

Today: `LLM_DAILY_TOKEN_BUDGET = 100,000` tokens per workspace per UTC day; credits = tokens / 50 (D-SET-9); Starter has
500 credits a month (25,000 tokens), Growth 5,000 (250,000), Scale 20,000. `PLAN_ENFORCEMENT` is off today.

| Item | Estimate | Note |
|---|---|---|
| Coach turn | ~3.5k input (system + brief ~600 + 8 turns) + ~0.8k output ≈ **4.5k tokens** | No router call (pinned). 90 credits |
| A full coaching session | 10 to 14 turns ≈ **45k to 60k tokens** | ≈ 900 to 1,200 credits; about half the workspace's daily budget |
| Re-check | ≈ 3k tokens | 60 credits |
| Opener, seeding, pushes, floors | 0 | No model calls |
| `brief` section in other agents' context | +~400 input tokens per chat turn | Replaces a 160-char line; the in-flight prompt fix already adds the idea text |

**The real issue:** one coaching session costs about two months of a Starter plan's credits. That is a product call
(D-IDEA-7). Recommended: coach turns still count against the daily token budget (the abuse guard stays), but the first
60,000 coach tokens per workspace are **free of plan credits** (one full session plus re-checks); after that they bill
as normal. Implementation: `idea_briefs.coach_free_tokens_used` and a `credit_exempt_tokens` column on
`llm_usage_daily` that `billing/usage.py` subtracts. Touches the billing meter, so that slice gets an Opus review.

## 8. Security review checklist (what the slices must prove with tests)

- Brief text is user-authored: clipped and `<`/`>`-escaped before it enters any prompt (the `_clip` rule), so it can
  never close `</workspace_data>` or `</brief>`; the whole section stays inside the untrusted fence.
- The `<brief>` block is parsed with an allow-list (six keys, three levels, caps); unknown keys and oversize values are
  dropped; parsing never raises after the paid call; the block is stripped from the shown reply even if malformed.
- The coach cannot write outside the brief (no actions), and a coach write never overwrites a human edit (suggestion
  instead). Tested with a reply that tries both.
- Role matrix per endpoint (all 7 roles), including: mentor/BC/accountant/investor/legal advisor read 200, write 403,
  coach 403; a team member cannot read another member's coach conversation (404, existing rule).
- Cross-workspace: a brief id or conversation id from another workspace is 404.
- Optimistic concurrency: two writers, one gets 409, no lost update.
- Budget: a coach turn over budget returns the existing `BUDGET_FAILED_TEXT`; a free-allowance turn never makes billed
  credits negative.

## 9. Build slices (each ends with an SOP, a live-captured FE guide and a role-matrix test)

| Slice | Scope | Depends on | Review |
|---|---|---|---|
| **API A (recommended first)** | `idea_briefs` + versions migration, area registry + floors, seed from onboarding, GET/PATCH/versions/restore, roles, events, `brief` context section for the 4 agents, `idea_clarity` on dashboard + Validation overview | D-IDEA-2, 3, 8 | Sonnet + phase Opus |
| API B | `idea_coach` pinned agent + prompt, `POST /idea-brief/coach` + opener, `<brief>` parser + apply/suggestion rules, `focus` param, 8-turn history for the coach, `idea.brief.assess` re-check, credit allowance per D-IDEA-7 | A; D-IDEA-4, 7 | Opus (prompt injection + billing meter) |
| API C | Push to canvas, push to assumptions, stage suggestion + `all_clear` notification, mission nudge | A (B for the assumptions list) | Sonnet |
| FE 1 | Business Builder "Idea Brief" tab (six cards, levels, edit, versions, re-check), dashboard card, Validation banner | API A | walk |
| FE 2 | Coach split view (chat left, live brief right; at 375 a "Chat / Brief" toggle), area chips (`focus`), suggestion Accept/Dismiss, post-onboarding offer (D-IDEA-1), push buttons, stage prompt | API B + C | walk |
| Re-walk | Click every control, all 7 roles, 1440 + 375, on merged develop, real model | all | lead |

Why A first: it ships value with no new model spend (a saved, editable brief that every chat agent reads, plus the
indicator from floors), it unblocks FE 1 in parallel with API B, and it is the data the coach writes into.

## 10. Interfaces with other modules

- **AI Co-Founder:** `agents.py` (+1 agent, +`brief` section on the 4), `router.py` (exclude `idea_coach` from
  candidates), `orchestrator.py` (apply `<brief>`, coach history cap), `context.py` (+`brief` section). The Bench lists
  the coach with "Start" → the brief page; the chat Strategist may suggest it (prompt line, no new action kind).
- **Onboarding:** FE only (the offer after step 6). API unchanged; the seed reads `startup.description` and profile notes.
- **Business Builder:** new first tab; push writes through the canvas service so versions and append-only rules hold.
- **Validation:** banner + "Add to Validation" through the assumption service.
- **Billing:** one new usage column if D-IDEA-7 (b).
- **Analytics:** `idea_brief.updated` can feed an "idea clarity over time" metric later; not in scope.

## 11. Out of scope for v1

Brief export to a Document (easy later via D-BB-2), sharing the brief outside the workspace, multiple ideas per
workspace (the founder pivots by editing; versions keep the old one), voice input, a separate coach per stage
(a "Validation coach" or "Pitch coach" can reuse the same pinned-agent shape later).
