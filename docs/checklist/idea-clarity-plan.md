# Idea Clarity (Idea Coach + Idea Brief): decisions and plan (design pass, 2026-12-02)

Design: `docs/superpowers/specs/2026-12-02-idea-clarity-design.md`. Status: **in build; D-IDEA-1..8 ACCEPTED as recommended by
Adebayo 2026-12-03.** API A merged 2026-12-04; FE 1 PR open. Source: first real-user feedback 2026-12-02 (the AI "just goes to the next thing"; "what helps a
founder who isn't clear about their idea get clarity before the next stage?"). Read against API `origin/develop`
`46da1b7d`, FE `origin/develop` `d1e8164`.

## Headline
Today only the AI Co-Founder chat is multi-turn, and its orchestrator re-routes every message. Onboarding takes a one-liner
and generates a stage template roadmap at once; nothing asks a follow-up, scores clarity or advances the stage. This adds a
**coach** (a pinned-only 5th agent on the existing chat machinery) that asks one question at a time across six areas and
writes a **living Idea Brief** saved to the workspace, with a per-area clarity indicator that nudges before Validation and
feeds the canvas, Validation assumptions and every chat agent's context.

## Decisions for Adebayo (genuine product calls)

| ID | Question | Options (cost) | Recommended |
|---|---|---|---|
| **D-IDEA-1** | Where does a founder meet the coach? | (a) **Offer after onboarding** ("Get your idea clear first, about 10 min": Start / Skip) for stage `idea` or `validation` or a one-liner under 12 words; everyone else through the dashboard card, the Business Builder "Idea Brief" tab, the Validation banner and the chat. Existing workspaces get a seeded brief and see the dashboard card once. Cost: one FE interstitial. (b) Offer to every new founder whatever the stage. Cost: same; adds a step for clear founders. (c) No onboarding offer; dashboard card and other entry points only. Cost: least, but the unclear founder lands on a roadmap first, which is the complaint | **(a)** |
| **D-IDEA-2** | Who sees the brief? | (a) **Every member reads, founder + team member edit** (exactly the Business Builder canvas rule; anything in the brief can be pushed into a canvas everyone already reads). Coach chats stay private to their creator. (b) Founder + team member only (stricter than the canvases it feeds). (c) (a) plus business consultants may *suggest* edits (D-BB-3 style). Cost: a suggestion flow, a slice later | **(a)**, (c) later if consultants ask |
| **D-IDEA-3** | How is clarity judged and shown? | (a) **Three levels per area (Missing / Rough / Clear) + "4 of 6 clear"**, level proposed by the coach in the same reply, with code floors it cannot override (empty = missing, under 12 words = at most rough, two named alternatives, an assumption needs a test); a person's edit is "edited since last check" until **Re-check** (one ~3k-token call). No numeric score. (b) A 0-100 score (looks precise, isn't; invites gaming). (c) Deterministic rules only, no AI judgement (free and predictable like D-IR-1, but cannot tell "people in Nigeria" from a real segment) | **(a)** |
| **D-IDEA-4** | Does the coach write into the brief by itself? | (a) **Yes, live, with history**: each coach update is a version (undo by restore); an area a person edited since the coach last wrote it gets a "Coach suggests…" Accept / Dismiss instead, so human text is never overwritten. (b) Every coach update is a confirm chip (the AI Co-Founder action pattern). Safer, but the brief no longer fills as you talk, and 6 to 12 clicks per session | **(a)** |
| **D-IDEA-5** | How does the brief reach the canvas and Validation? | (a) **Explicit, confirm-first pushes**: "Send to Lean Canvas" / "Business Model Canvas" (append-only, a canvas version, D-BB-1/4) and "Add to Validation" (pick assumptions → `Assumption` rows, riskiest = high risk), 409 on repeats. (b) Live sync brief → canvas blocks. Cost: overwrites the founder's later canvas edits; two sources of truth | **(a)** |
| **D-IDEA-6** | Should a clear brief move the stage? (today the stage never advances) | (a) **Suggest, founder confirms**: the first time the brief reaches 6/6 (or 5/6 with the riskiest assumption clear) and stage is `idea`, "Move to the Validation stage?"; on yes the stage changes and a roadmap replan is offered, not run. (b) Move automatically. (c) Never touch the stage (leaves "stage never advances" as is) | **(a)** |
| **D-IDEA-7** | Who pays for coaching tokens? A full session is ~45k-60k tokens ≈ 900-1,200 credits; Starter has 500 credits a month (`PLAN_ENFORCEMENT` is off today, so this bites only once it is on) | (a) Normal AI usage: counts against the daily budget and plan credits. Cost: 0 to build; a Starter founder can't finish one session once enforcement is on. (b) **First 60,000 coach tokens per workspace free of plan credits** (still inside the 100k daily budget as the abuse guard), then normal billing. Cost: one usage column + a change to the billing meter (Opus review); about ₦0 revenue lost since Starter is free anyway. (c) Coaching always credit-free. Cost: an unbounded model bill on free accounts | **(b)** |
| **D-IDEA-8** | Which areas? | (a) **The six asked for**: problem, customer, solution, alternatives/competition, why now, riskiest assumption; money (pricing, revenue model) stays in the canvas and Finance. (b) Add a 7th "How you'll make money". Cost: ~1 more coaching turn and more tokens per session; overlaps the revenue-model page. Areas are a code registry, so adding it later is cheap | **(a)** now, revisit after the first 20 briefs |

## Lead defaults (reversible, no product call needed)
- **L1** Shape: pinned-only 5th agent `idea_coach` on the chat machinery; the router never picks it or routes away from it.
- **L2** One active coach conversation per user per workspace; it opens with a canned, model-free opener (narrow exception
  to D-AI-8 because it is never empty); it shows in AI History under an "Idea" topic.
- **L3** Coach history window 8 turns (chat: 20); the brief carries the state.
- **L4** Brief versions follow D-BB-1 (snapshot per save, cap 50, restore = new version); PATCH uses optimistic
  concurrency (409 `BRIEF_VERSION_CONFLICT`).
- **L5** The `brief` context section goes to all four existing agents, clipped and escaped, inside the untrusted fence;
  read only by roles that can open both the brief and the chat.
- **L6** Validation banner: non-blocking, shown while fewer than 4 areas are clear or the riskiest assumption isn't,
  dismissed per user for 7 days.
- **L7** No emails: `idea_brief.all_clear` is an in-app notification to founders + team members only.

## Plan (mirrors the spec's slices; check off only when merged and verified)
- [x] D-IDEA-1..8 answered by Adebayo (2026-12-03: all accepted as recommended)
- [x] **API A (first)** (merged API #261, develop `c9283246`, 2026-12-04): `idea_briefs` + `idea_brief_versions` migration; area registry + floors; seed from onboarding on first read; `GET/PATCH /idea-brief`, versions, restore; role sets `IDEA_BRIEF_READ_ROLES` / `IDEA_BRIEF_WRITE_ROLES`; `idea_brief.updated`; `brief` context section for the 4 agents; `idea_clarity` on dashboard summary + Validation overview; role-matrix tests (7 roles); SOP; live-captured FE guide
- [x] **API B** (merged API #263, develop `1a3cd0eb`): `idea_coach` agent + prompt `agent.idea_coach@v1`; router exclusion; `POST /idea-brief/coach` + opener; `<brief>` parser (allow-list, caps, never raises) + apply/suggestion rules in the orchestrator's final write; `focus` param; 8-turn history; `POST /idea-brief/recheck` (`idea.brief.assess`); suggestion accept/dismiss; credit allowance per D-IDEA-7; Opus review; SOP; FE guide
- [x] **API C** (merged API #264, develop `ebb00e4f`, 2026-12-07): push to canvas; push to assumptions; stage suggestion accept/dismiss + `idea_brief.all_clear` notification; mission nudge; SOP; FE guide
- [x] **FE 1** (after API A): Business Builder "Idea Brief" tab; dashboard card; Validation banner; walk at 1440 + 375
  (merged FE #282, develop `fbc65c6`; walk 41/41 at 1440 + 375, `idea-brief-fe1-walk.md`; SOP `docs/sop/2026-12-04-idea-brief-fe1.md`)
  - [x] Idea Brief tab (first BB tab): six areas, Missing/Rough/Clear + hint, "N of 6 clear", per-area inline edit (F + TM), read-only for other roles
  - [x] Assumptions list edit (max 5, risk), versions drawer + preview + confirm-first restore
  - [x] 409 `BRIEF_VERSION_CONFLICT`: keep typed text, block saves, Reload latest
  - [x] Dashboard card from `idea_clarity` (Start vs Open; no link for roles without Business Builder)
  - [x] Validation banner (L6, names unclear areas, 7-day per-user snooze, never blocks)
  - [x] Merged to develop (FE #282); stage walk folds into the final re-walk below
  - Deferred to FE 2: Re-check button, "Edited since last check", coach suggestions (all done in FE 2); card "see once" and chat source chip link (still open, see FE 2 follow-ups)
- [ ] **FE 2** (after API B + C): coach split view (375: Chat / Brief toggle), area chips, suggestions, post-onboarding offer, push buttons, stage prompt; walk
  (built 2026-12-07 on `feature/idea-coach-fe-2`, PR open; walk 39/39 at 1440 + 375, `idea-coach-fe2-walk.md`; SOP `docs/sop/2026-12-07-idea-coach-fe2.md`)
  - [x] Coach split view `/business-builder/idea-brief/coach`: chat left, live brief right; 375 Chat / Brief toggle with an "updated" dot
  - [x] Area chips send the next message with `focus`; the opener, Cancel, Regenerate, thumbs; the free-allowance note
  - [x] Brief re-read on every settled reply; changed areas marked "Updated"; "Written by the Idea Coach"; "Edited since last check"
  - [x] Suggestions: "Coach suggests" + its level; Accept (confirm replace) / Dismiss; 404 reloads; read-only roles see no buttons
  - [x] Re-check my brief (job poll; ready / nothing_to_check / over_budget / 409 / 429 copy)
  - [x] Post-onboarding offer (D-IDEA-1: stage idea/validation or one-liner < 12 words) after "Do it later"; Start / Skip
  - [x] Push: Lean / BMC / Validation, dry run first with the brief `version`, same `version` on confirm; 409 BRIEF_VERSION_CONFLICT re-reads + re-previews; NOTHING_NEW / ALREADY_ADDED as info; CANVAS_VERSION_CONFLICT retry; canvas-null dry run never read
  - [x] "Move to the Validation stage?": founder only (`can_answer`), Yes offers roadmap templates (apply on click), Not now, 409 STAGE_ALREADY_CHANGED
  - [x] Mission nudge "Open the Idea Coach" (mission page + dashboard card) → coach with the chip preselected; `idea_brief.all_clear` notification opens the Idea Brief
  - [ ] Merged to develop
- [ ] Click-every-control re-walk on merged develop, 7 roles, 1440 + 375, real model

## Risks and open questions (not product calls)
- The in-flight chat prompt fix also puts the full idea in context; API A's `brief` section should replace that line once a
  brief exists, so the idea is not in the prompt twice. Coordinate with that session's PR.
- Real-model quality of the coach (does it really ask one question and push on vague answers?) can only be judged live;
  plan a 3-founder dogfood (placeholder workspaces) before FE 2 ships, and keep the prompt versioned.
- Testers use www (main); none of this reaches them until the held develop → main release.
