# Tools directory FE: every-control walk (2026-12-18)

Branch `feature/tools-fe` (PR innocent98/cofoundaz#321), `next dev` on `localhost:3961` with
`API_PROXY_TARGET=http://localhost:8000`. Local API on develop `db96fcd3`, migration **0119_tools** (migrated by
the lead on Adebayo's OK; this walk did not migrate or restart anything). Workspace NovaPay.

**How:** a scripted Chromium (one script per side, not the Playwright suite). Each check reads the page text,
element attributes or the network log. Every role ran at **1440 x 900** and **375 x 812**. Each role used its own
host (`localhost`, `tm.localhost`, `m.localhost`, `ac.localhost`, `la.localhost`, `admin.localhost`) so cookies
stayed apart.

**Accounts (local, throwaway, `@example.com`).**
- Workspace roles: founder `throwaway-founder`, team member `rewalk-tm`, mentor `bb-mentor-1`, accountant
  `import-walk-accountant`, legal advisor `doc-advisor`.
- Staff, made for this walk through the real API: sign-up, verify through the console email link, TOTP enrolled
  through `/auth/mfa/totp/setup`.
  - `tools-walk-sa-a3` is a Super Admin, set by `python -m app.scripts.create_super_admin`.
  - `tools-walk-admin-moderation-a3` is an Admin with `moderation`, and `tools-walk-admin-support-a3` an Admin with
    only `support`. Both were invited by the Super Admin through `POST /super-admin/staff`.
- Authenticator codes were computed from the enrolled secrets and never reused. The secrets are not committed.

**Legend.** ✅ pass. ❌ defect (see Findings). ⚠ note.

## 1. `/tools`: founder, team member, mentor, accountant, legal advisor (each at 1440 and 375)

Every row below passed for all five roles at both sizes (5 × 2 × 17 checks, 170 ✅).

| Control / check | Result |
|---|---|
| Sign in; sidebar has **Tools**, right after Learning Academy where that is shown (mentor, accountant and legal advisor have no Academy; Tools is still there) | ✅ |
| Sidebar **Tools** opens `/tools` (client-side) | ✅ |
| h1 "Tools", subtitle "Tools startups use, in one place. Free to browse." | ✅ |
| Chips: All + the 14 categories from the API, in API order | ✅ |
| Featured row: Luran AI, Beyric Note Taker; "More tools": GitHub, Paystack, Flutterwave | ✅ |
| Luran card: initials "LA" (no logo), Featured pill, **"by Beyric" exactly once** (no "by by"), Paid, Customer support, one-liner | ✅ |
| Nothing on the page says "built by Cofoundaz"; no commission note (no seed tool earns one) | ✅ |
| GitHub: "Free plan", no Connect | ✅ |
| No horizontal page scroll (at 375 the chips scroll in their own row) | ✅ |
| Visit: `href=https://www.luranai.com`, `target=_blank`, `rel="noopener noreferrer"` | ✅ |
| Visit click: new tab opens luranai.com, `/tools` stays, `POST /tools/{id}/click` → 204 | ✅ |
| Chip **Payments** → Paystack, Flutterwave only; chip `aria-pressed=true`; Featured row hidden | ✅ |
| Search "zoom" (debounced) → Beyric Note Taker only | ✅ |
| Search with no match → "No tools match your search.", chips kept | ✅ |
| **Clear filters** → all 5 tools, search box empty | ✅ |
| Founder, team member, accountant: **Connect** on Paystack → `/finance/integrations` opens (Integrations page), connect click 204 | ✅ |
| Mentor, legal advisor: no **Connect** button (Visit still there) | ✅ after Finding 1 fix |

## 2. Admin portal › Tools

| Control / check | Mod 1440 | Mod 375 | SA 1440 | SA 375 | Support-only 1440 / 375 |
|---|---|---|---|---|---|
| Sign in with password + TOTP, lands on Admin Portal | ✅ | ✅ | ✅ | ✅ | ✅ / ✅ |
| **Tools** tab shown (moderation, Super Admin) / hidden (support only: tabs Dashboard, Workspaces, Users, Support) | ✅ | ✅ | ✅ | ✅ | ✅ hidden / ✅ hidden |
| Table: Luran AI, Beyric Note Taker first (featured), then the rest | ✅ | ✅ | ✅ | ✅ | n/a |
| Paystack row: Payments, Paid, Shown, clicks 7d / 30d / all = 12 / 12 / 12 (the section 1 Connect clicks) | ✅ | ✅ | ✅ | ✅ | n/a |
| No horizontal page scroll (the table scrolls inside its box) | ✅ | ✅ | ✅ | ✅ | n/a |
| Add: a 5-character reason keeps **Add tool** disabled | ✅ | ✅ | ✅ | | |
| Add `http://example.com` → under Link: "The link must start with https://." | ✅ | ✅ | ✅ | | |
| Add `https://localhost` → "The link must point to a public website." | ✅ | ✅ | ✅ | | |
| Maker "by Cofoundaz" → "The maker line can't name Cofoundaz as the maker." | ✅ | ✅ | ✅ | | |
| Name "github" → under Name: "A tool with that name is already listed." (409) | ✅ | ✅ | ✅ | | |
| Valid add (Connect select, commission box) → row appears, notice "… added. Your reason is recorded in the audit log." | ✅ | ✅ | ✅ | | |
| Edit: **Save changes** off with "No changes yet."; price + maker → PATCH body has only `price`, `maker`, `reason` | ✅ | ✅ | ✅ | | |
| Move up → one place up, `PUT /admin/tools/order` with every id; first featured can't move up, last featured can't move down | ✅ | ✅ | ✅ | | |
| Logo SVG → "Logo must be a PNG, JPG or WebP image.", no request, no dialog | ⚠ script | ✅ | ✅ | | |
| Logo > 1 MB PNG → "Logo must be 1 MB or smaller.", no request | ⚠ script | ✅ | ✅ | | |
| Logo 64 px PNG + reason → `POST …/logo` 200, notice "Logo for … uploaded." | ✅ | ✅ | ✅ | | |
| Hide: confirm says "Hiding removes … from every user's Tools page at once."; row → Hidden, **Show** appears | ✅ | ✅ | ✅ | ✅ (GitHub) | |
| Show again with a reason → Shown | ✅ | ✅ | ✅ | ✅ | |

⚠ script: in the first moderation run the script looked the alert up with `getByRole('alert')`, which also
matched Next's route announcer. The page was right. The locator was fixed, and the moderation 375 run and the Super
Admin 1440 run passed both checks.

## Findings

| # | Severity | Finding | Status |
|---|---|---|---|
| 1 | Medium | **Connect led mentors (and investors, legal advisors) to "You don't have access to this page."** Every role saw Connect on Paystack and Flutterwave, but `/finance` is founder, team member and accountant only. | **Fixed on the branch:** Connect shows only when `canOpenPath(connect_route, role)` (`app/(dashboard)/tools/page.tsx`). Unit test for 5 roles; re-walked for all five roles. |
| 2 | Low (test) | `app/admin-portal/admin-portal.test.tsx` L5 flaked on CI (clicked "Suspend user" before the profile loaded). Same family failed on another branch's run (50336262815). | Fixed: the test waits for the button. |

## Not walked live (and why)

- **Investor:** investors can't be invited from Team (`TeamInviteRequest` refuses the role; they join through
  Funding), and the existing local investor account's password is not recorded. The investor's FE behaviour on this
  page equals the mentor's (same list per the API capture `list_investor.json`, and no Finance so no Connect). The
  mentor and legal advisor runs cover it live, and the role table unit test covers investor.
- **Hidden tool disappears from `/tools`:** the Admin hide was walked; that the founder list drops it is verified
  live by the API's journey (guide section 3), not re-checked from the FE here.
- **Logo image:** the local API stores a relative path (`var/storage/…`), so the uploaded logo renders as initials
  (the FE falls back on a load error). Stage and production use Cloudinary URLs; not seen live.
  Since 2026-12-18 the seeded tools (except Paystack) use static logos in `public/tools/logos/`, set by API
  migration `0122_tools_seed_logos`; see the FE SOP's "Seeded tool logos" section.
- **Signed out:** `/tools` with no session → `/login?session=expired&next=%2Ftools` (seen while setting up the
  script: a full page reload on `:3961` lost the session, ⚠ a local dev-server cookie quirk on that port, not
  part of this change, so the walk navigated in-app).

## Left on the local stack

- Three tools named "Walk Tool …" (Productivity, Paid, "by Walk Co"), **hidden** after the walk. The API has no
  delete. They are visible only in Admin › Tools.
- Staff: every `tools-walk-*` staff row is revoked (`a2` and `a3` Admins, and `tools-walk-sa-a2`), except
  `tools-walk-sa-a3` (a Super Admin can't revoke itself). Revoke it from Super Admin › Staff when convenient.
