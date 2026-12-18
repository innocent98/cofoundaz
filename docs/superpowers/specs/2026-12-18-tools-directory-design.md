# Tools: a free directory of startup tools (design)

Date: 2026-12-18. Owner: lead 32. Decisions D-TOOL-1..7 accepted by Adebayo ("Accept all seven", 2026-12-18), with
D-TOOL-4 corrected the same day: featured tools are built by people on our team, **not** "built by Cofoundaz", so
the page never claims Cofoundaz made them.

## 1. What the feature is (in the founder's words)

"I don't know which tools to use for accounting, payments, code or meetings." **Tools** is one page listing tools a
startup needs, each with what it does, whether it is free, and a link to it. Listing is free; Cofoundaz does not
charge for it. A few tools made by people on our team are **Featured** at the top. Paystack and Flutterwave, which
Cofoundaz already integrates, also get a **Connect** button that opens the Finance integrations screen.

Staff keep the list in **Admin › Tools**: add, edit, hide, reorder, upload a logo. Adding a tool needs no code
change and no deploy.

## 2. Decisions

| ID | Decision (accepted 2026-12-18) |
|---|---|
| D-TOOL-1 | Its own **Tools** item in the sidebar, group RESOURCES (after Learning Academy), visible to everyone now. Not part of the hidden Marketplace. The Marketplace mock `/marketplace/tools` ("Partner tools & deals", hard-coded data, no API) is removed so there is one catalogue; when the Marketplace is unhidden, its Tools tab links to `/tools`. |
| D-TOOL-2 | Staff manage the list in **Admin › Tools** (Admin with `moderation` scope; Super Admin passes). Add, edit, hide/show, reorder, logo upload. |
| D-TOOL-3 | Each tool: logo, name, one-line description, category, price label (**Free** / **Free plan** / **Paid**), link (**Visit**). |
| D-TOOL-4 | **Featured** tools are pinned first and labelled **Featured**, with an optional plain maker line staff type ("by Beyric"). Never "Built by Cofoundaz". |
| D-TOOL-5 | Every signed-in user sees Tools, in every role (no company data in it). Search by name or description, filter by category. |
| D-TOOL-6 | Links open in a new tab (`rel="noopener noreferrer"`). Each click is counted per tool (staff see the counts). A link that earns Cofoundaz money is marked `earns_commission` and the card says "Cofoundaz may earn a commission". No discount or perk claims unless staff enter a real one; none in v1. |
| D-TOOL-7 | Tools Cofoundaz integrates get **Connect**, which deep-links to the existing screen: Paystack and Flutterwave → `/finance/integrations`. A tool's `connect_route` is chosen from a fixed allow-list, never free text. |

Out of v1: founders saving "my tools"; AI picks from the roadmap; reviews or ratings; perks and deal codes.

## 3. Seed list (staff can change all of it after launch)

| Tool | Category | Price | Link | Featured | Connect |
|---|---|---|---|---|---|
| Luran AI | Customer support | Paid (check) | https://www.luranai.com | yes, "by Beyric" | no |
| Beyric Note Taker | Meetings & notes | Paid (check) | https://notes.beyrictech.com | yes, "by Beyric" | no |
| GitHub | Code & development | Free plan | https://github.com | no | no |
| Paystack | Payments | Paid (per transaction) | https://paystack.com | no | `/finance/integrations` |
| Flutterwave | Payments | Paid (per transaction) | https://flutterwave.com | no | `/finance/integrations` |

Confirmed live 2026-12-18: luranai.com ("AI customer support agent built in Lagos", WhatsApp and web chat) and
notes.beyrictech.com ("joins your Google Meet and Zoom calls and writes clear notes"), both made by Beyric
(beyrictech.com). Adebayo adds the rest himself, or sends a list to seed. Price labels marked "(check)" are for
Adebayo to confirm before launch; the seed migration ships them as staff can see and edit.

Categories (fixed list, so the filter stays tidy; staff pick one): Accounting & finance, Payments, Banking,
Code & development, Design, Marketing, Sales & CRM, Customer support, Meetings & notes, Productivity,
Legal & compliance, HR & payroll, Hosting & cloud, AI.

## 4. Data (API)

Migration `0119_tools`:

`tools`: `id` uuid, `slug` unique, `name` (≤80), `one_liner` (≤160), `description` (≤1,000, optional),
`category` (enum above, `native_enum=False`), `price` (`free` / `free_plan` / `paid`), `url` (https only, ≤500),
`logo_url` (nullable), `featured` bool, `maker` (≤60, nullable), `connect_route` (nullable, allow-list:
`/finance/integrations`), `earns_commission` bool, `sort_order` int, `active` bool, `created_by`, timestamps.

`tool_clicks`: `id`, `tool_id`, `user_id`, `startup_id` (nullable), `kind` (`visit` / `connect`), `at`. Count
endpoint aggregates; no per-user view for staff (counts only).

## 5. Endpoints

Founder side, any signed-in user, no workspace header needed:
- `GET /tools?category=&q=` → active tools, featured first, then `sort_order`, then name. No pagination needed
  under 200 tools; cap the response at 200.
- `POST /tools/{id}/click` `{kind}` → 204. Rate limit per user (e.g. 60/minute). The FE opens the link itself,
  so a slow or failed count never blocks the visit.

Admin (`require_staff("moderation")`, audit every write with the reason pattern Admin already uses):
- `GET /admin/tools` (all, with `active`, click counts for 7 / 30 days and all time)
- `POST /admin/tools`, `PATCH /admin/tools/{id}`, `POST /admin/tools/{id}/hide|show`
- `PUT /admin/tools/order` `{ids: [...]}`
- `POST /admin/tools/{id}/logo` (PNG, JPEG or WebP; no SVG, which can carry script; same magic-byte check and `get_storage().save`
  pattern as `POST /workspace/logo`, `app/api/v1/endpoints/workspace.py:161`; ≤1 MB, so no nginx change)

Validation: `url` must be `https://` with a public host; `connect_route` must be on the allow-list; slugs unique;
names unique case-insensitively.

## 6. Screens (FE)

- **`/tools`**: title "Tools", subtitle "Tools startups use, in one place. Free to browse." Search box, category
  chips, a **Featured** row, then a grid of cards: logo, name, price label, category, one-liner, maker line if
  set, **Visit** (and **Connect** where set), commission note where set. Empty state for no matches. 1440 and 375.
- **Admin › Tools** (`/admin/tools`): table with name, category, price, featured, active, clicks (7 d / 30 d / all);
  add/edit drawer; hide/show; drag or up/down to reorder; logo upload. Every write asks for a reason.
- Sidebar: **Tools** in RESOURCES. Sidebar test updated; the hidden-modules test still holds.
- Remove `app/(dashboard)/marketplace/tools/page.tsx` and the mock `tools` in `hooks/useMarketplaceApi.ts`.

## 7. Risks

- **Stale or broken links:** the Admin table shows each tool's last edit date; a later slice can check links.
- **Claims:** no "built by Cofoundaz", no discounts, commission disclosed (D-TOOL-4, D-TOOL-6).
- **Open redirect:** the API never redirects; the FE opens the stored `https://` URL, and only staff can set it.

## 8. Slices

1. **API A**: migration, models, `GET /tools`, click, Admin CRUD, reorder, logo, seed rows (section 3), tests,
   live e2e journey with captures, FE guide `docs/fe-integration-guide-tools.md`, SOP, checklist.
2. **FE A**: `/tools`, sidebar item, remove the Marketplace mock; Admin › Tools; tests built from the API's live
   captures; every-control walk (founder, team member, mentor, investor, Admin, Super Admin; 1440 and 375).
