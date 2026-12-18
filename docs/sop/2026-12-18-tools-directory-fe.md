# Tools directory FE (slice A)

**What shipped:** the `/tools` page every signed-in user can open, a **Tools** sidebar item in RESOURCES, the
Marketplace tools mock removed, and an Admin portal **Tools** tab where staff with the `moderation` scope (or a
Super Admin) add, edit, hide, reorder and upload logos. Branch `feature/tools-fe`, PR "feat(tools): Tools directory
FE (slice A)". Builds on API PR 290 (`db96fcd3`, migration `0119_tools`).

## Why
Founders asked which tools to use for accounting, payments, code and meetings. D-TOOL-1..7 (accepted 2026-12-18,
spec `docs/superpowers/specs/2026-12-18-tools-directory-design.md`) make Tools one free, staff-curated catalogue.
The old `/marketplace/tools` page was hard-coded, invented perks ("Up to $10k in credits") and had no API.

## How
- **Contract from captures, not guesses.** Every API body used in types and tests is a live capture from the API's
  e2e journey, copied verbatim into `test/fixtures/tools/` (30 files). The founder `Tool` (14 fields) and Admin
  `AdminTool` (+ `sort_order`, `active`, timestamps, `clicks`) are separate types, as the API guide warns.
- **Clicks are fire and forget.** Visit is a real `<a target="_blank" rel="noopener noreferrer">`; its `onClick`
  calls `recordToolClick(id, 'visit')`, which never awaits and swallows any failure (`keepalive` so the request
  survives the tab switch). Connect is a Next `<Link>` to `connect_route` plus a `connect` click.
- **No maker claims of our own.** The card shows `maker` verbatim ("by Beyric"); nothing in the FE writes a maker
  (D-TOOL-4). The commission note shows only when `earns_commission` is true (D-TOOL-6).
- **Logos:** `logo_url` is used as the `src` as given; a missing or broken image falls back to initials
  (`components/tools/tool-logo.tsx`). Locally the API stores a relative path, so logos show as initials there.
- **Admin writes reuse `ReasonActionModal`** from the Reports view (reason only, 10-500 characters). The tools API
  takes no authenticator code, so `StaffActionDialog` (reason + TOTP) does not fit.
- **Reorder:** up/down within two groups (Featured, then the rest), because the API always lists featured first.
  The request carries every id, hidden tools included. A `TOOL_ORDER_MISMATCH` shows the API message and reloads
  the list so a retry sends current ids.
- **Edit sends only what changed** (Save stays off with "No changes yet."); create omits empty optional fields.
  Field errors land under their field: `field_errors[].field` from 422s, and `TOOL_NAME_TAKEN` / `TOOL_SLUG_TAKEN`
  (409) under Name / Slug.
- **Connect is a select** with None and `/finance/integrations` only (the API allow-list).
- **Connect follows the viewer's access:** it shows only when `canOpenPath(connect_route, role)`, so a mentor,
  investor or legal advisor (no Finance) sees Visit only. Found in the walk (Finding 1): Connect had led them to
  "You don't have access to this page."
- Rejected: a separate `/admin/tools` route (the portal is one page with tabs; the spec's path is the tab);
  drag-and-drop reorder (up/down is enough at under 200 tools and is keyboard friendly).

## What's involved
| Path | Change |
|---|---|
| `lib/api/tools.ts` | types, list/click, Admin list/create/patch/hide/show/order/logo, `toolLogoProblem`, `toolInitials` |
| `app/(dashboard)/tools/page.tsx` | the page: search (300 ms debounce, ≤80 chars), chips, Featured row, grid, states |
| `components/tools/tool-logo.tsx` | logo or initials |
| `components/sidebar.tsx` | Tools after Learning Academy (no `NAV_ROLES` entry, so every role sees it) |
| `app/(dashboard)/marketplace/tools/page.tsx` | deleted; `marketplace/layout.tsx` tab now "Tools" → `/tools` |
| `hooks/useMarketplaceApi.ts` | mock `tools` and `PartnerTool` removed |
| `components/admin/admin-tools-view.tsx` | table, drawer, hide/show, reorder, logo upload |
| `app/admin-portal/page.tsx` | Tools tab behind `hasAdminScope(me, 'moderation')` |
| `test/fixtures/tools/*.json` | verbatim API captures |

## Verification
- `npm run typecheck`, `npm run lint` clean; touched tests green locally: `lib/api/tools.test.ts` (9),
  `app/(dashboard)/tools/tools-page.test.tsx` (9), `components/admin/admin-tools-view.test.tsx` (11),
  `components/sidebar.test.tsx` (14, the hidden-modules test included), `app/admin-portal/admin-portal.test.tsx`.
- CI runs the full unit suite, build and E2E.
- Every-control walk against local API 0119 at 1440 and 375: `docs/checklist/tools-fe-walk.md` (founder, team
  member, mentor, accountant, legal advisor, Admin with and without `moderation`, Super Admin; investor not live).

## Operate / roll back
Needs the API at `0119_tools` or later (otherwise `/tools` shows the API's error with Try again, and the Admin tab
shows its load error). Revert the PR to roll back; nothing in the FE stores state.

## Follow-ups
- Logo `src` for local storage is a relative path the FE cannot load (API guide marks the Cloudinary form as the
  real one); initials show instead. Fine on stage and production.
- 429 on clicks is swallowed by design; staff counts may undercount a user clicking more than 60 times a minute.

## Seeded tool logos (2026-12-18)

Adebayo asked for the tools' real logos. The four that could be fetched are shipped as static files in
`public/tools/logos/<slug>.png`, and API migration `0122_tools_seed_logos` points each seeded tool's `logo_url` at
`/tools/logos/<slug>.png` (same origin as the page, so it works on www, stage and local alike, with no storage
service involved). The FE needed no code change: `ToolLogo` already renders `logo_url` and falls back to initials
on a load error.

| File | Source (downloaded 2026-12-18 with Adebayo's OK) | Size |
|---|---|---|
| `github.png` | `github.githubassets.com/apple-touch-icon-180x180.png` | 180×180 |
| `flutterwave.png` | `flutterwave.com/apple-touch-icon.png` | 76×76 |
| `beyric-note-taker.png` | `notes.beyrictech.com/icons/apple-touch-icon.png` | 180×180 |
| `luran-ai.png` | `luranai.com/favicon.ico`, converted to PNG | 48×48 (soft on high-DPI screens) |

Paystack's site refuses automated requests, so Paystack still shows initials until a logo is uploaded in
Admin › Tools or added here. `components/tools/tool-logo-assets.test.ts` checks each file exists, is a PNG and is
under 1 MB. A logo staff upload later in Admin replaces the static one.

