# Hub tab help hints (2026-12-17)

## What shipped

A small help icon (lucide `CircleHelp`, 14px, muted) on every sub-tab chip of the visible hubs. Hovering, focusing or tapping it shows one plain-English sentence on what the tab is for. It is never on screen otherwise. Branch `feature/hub-tab-hints`, PR to `develop` (see the PR for the head).

## Why

Adebayo (screenshots of the Validation and Finance tab rows): a normal founder does not know what "Smoke tests", "Assumptions" or "MVP feedback" mean. A permanent caption would clutter the row, so the help appears only on demand.

## How

| Decision | Choice | Why / alternative rejected |
| --- | --- | --- |
| Where the icon lives | A sibling of the tab's `<Link>` (or `<button>`), absolutely placed over the chip's right padding | Nesting a button inside an `<a>` is invalid HTML (axe `nested-interactive`) and makes "click does not navigate" depend on `preventDefault` alone |
| One component for all hubs | `HubTabChip` wraps each tab; it looks up its copy by `href` | Each layout keeps its own chip classes; only the tag changes. No per-layout restyle |
| Copy location | `lib/hub-tab-hints.ts`, one map keyed by tab href | Adebayo edits one file; a tab with no entry renders exactly as before |
| Tooltip placement | Portalled to `<body>`, `position: fixed`, clamped 8px inside the viewport, max `min(260px, 100vw - 16px)`, flips above when there is no room below | The tab rows scroll horizontally (`overflow-x: auto`), which would clip an in-row tooltip |
| Show / hide | Mouse: pointer enter/leave on the icon. Keyboard: focus/blur. Touch: tap toggles, tap outside or Escape closes. Scroll or resize closes it | Touch taps fire focus before click, so focus defers to the click when a pointer started it (otherwise a tap would open then instantly close) |
| 44px touch target | 16px icon plus an invisible `::after` box (`-inset-[14px]`) | Chips keep their size. Rows whose chips are shorter than 44px got matching padding plus negative margin on the scroll container (`py-2 -my-2`, `py-2.5 -my-2.5`, `pt-1.5 pb-2.5 -my-1.5`), so the hit box is not clipped and the layout does not move |
| Sales and Assessment | `HubTabChip onSelect` renders a `<button>` calling `router.push`, as before | Their tabs were buttons and a test relies on that |
| Hidden modules | Marketplace, Investor Readiness, Funding untouched | Adebayo keeps them hidden |

## What's involved

| File | Change |
| --- | --- |
| `components/hub-tab-hint.tsx` | New: `HubTabHint` (icon + portalled tooltip) and `HubTabChip` (tab + hint) |
| `lib/hub-tab-hints.ts` | New: all tab copy (89 tabs, 15 tab rows) |
| `components/hub-tab-hint.test.tsx` | New: hover shows, leave hides, focus shows, blur hides, Escape closes, tap toggles, tap outside closes, icon click does not navigate, label still navigates, copy has no dashes |
| `app/(dashboard)/{validation,finance,marketing,sales,business-builder,analytics-reports,academy,ai,assessment,health,mission,roadmap,legal,documents}/layout.tsx` | `Link`/`button` tab to `HubTabChip`; scroll-row padding where needed |
| `components/calendar/sub-nav.tsx` | Same, underline-tab variant (`hintPad="1.5rem"`, icon `right-0`) |

## Verification

- `npm run typecheck`, `npm run lint` on touched files: clean.
- Unit: `components/hub-tab-hint.test.tsx` plus the existing tests of touched hubs (assessment, mission, roadmap, health, legal mobile, marketing, validation components): all pass.
- Live walk on local dev (port 3000, local API), placeholder founder: 89 icons on 15 tab rows, all pass at 1440 and 375, plus real mouse, keyboard and tap spot checks: `docs/checklist/hub-tab-hints-walk.md`. The walk found two issues, both fixed: hit box clipped on short-chip rows, and unrelated scrolls closing the tooltip.

## Operate / roll back

Pure FE. To change wording, edit `lib/hub-tab-hints.ts`. To remove a hint from one tab, delete its entry. To roll back, revert the PR.

## Follow-ups

- Tabs added to a hub later need an entry in `lib/hub-tab-hints.ts` (no entry = no icon, so nothing breaks).
- If Marketplace, Investor Readiness or Funding are unhidden, add their tabs here and wrap their chips.
