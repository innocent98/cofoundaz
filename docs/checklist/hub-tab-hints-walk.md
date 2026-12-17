# Hub tab hints: walk (2026-12-17)

Branch `feature/hub-tab-hints`. Local dev server (port 3000) against the local API (`http://localhost:8000`), a placeholder founder made for this walk (`hub-hints-…@example.com`, workspace "Placeholder Hints Co", onboarding completed through the API). SOP: `docs/sop/2026-12-17-hub-tab-hints.md`.

**Result: PASS. 89 hint icons across 15 tab rows, every one checked at 1440 x 900 and at 375 x 812 (178 icon walks).** Hidden modules (Marketplace, Investor Readiness, Funding) are not in scope.

## How it was walked

1. **Scripted pass per icon**, each hub loaded in a same-origin iframe sized to the viewport, so the page's own media queries apply:
   - **1440:** hidden before hover; pointer enter shows it; pointer leave hides it; tooltip inside the viewport and at most 260px wide; no em or en dash; the 44px hit box answers at +/-20px up, down, left and right of the icon centre (not clipped by the scrolling row); mouse click opens it and the URL does not change; Escape closes; focus shows, blur hides; touch tap opens, tap outside closes.
   - **375:** tap opens; tooltip inside the viewport and at most 260px wide; 44px hit box; second tap closes; tap outside closes; Escape closes; no navigation.
2. **Real input spot checks** (browser pointer and keyboard, not synthetic events): mouse hover at 1440, real Tab key and Escape at 1440, real click on an icon at 1440, real click on another tab's icon at 375 (no navigation), click outside at 375 (closes), click on the tab label at 375 (navigates to `/validation/assumptions`).

## Results per tab row

| Hub | Route walked | Icons | 1440 | 375 |
| --- | --- | --- | --- | --- |
| Validation | `/validation` | 7 | PASS | PASS |
| Finance | `/finance` | 7 | PASS | PASS |
| Marketing | `/marketing` | 8 | PASS | PASS |
| Sales | `/sales` | 6 | PASS | PASS |
| Business Builder | `/business-builder` | 12 | PASS (see note 2) | PASS (see note 3) |
| Analytics & Reports | `/analytics-reports` | 3 | PASS | PASS |
| Academy | `/academy` | 5 | PASS | PASS |
| AI Co-Founder | `/ai` | 5 | PASS | PASS |
| Assessment | `/assessment` | 4 | PASS | PASS |
| Health Score | `/health` | 5 | PASS (see note 1) | PASS |
| Daily Mission | `/mission` | 5 | PASS (see note 1) | PASS |
| Roadmap | `/roadmap` | 6 | PASS (see note 1) | PASS |
| Legal | `/legal` | 6 | PASS | PASS |
| Documents | `/documents` | 5 | PASS | PASS |
| Calendar | `/calendar` | 5 | PASS | PASS |
| **Total** | | **89** | **89/89** | **89/89** |

## Found and fixed during the walk

1. **Hit box clipped on Health, Mission, Roadmap.** Their chips are shorter (`py-1.5`), so the 44px hit box poked out of the horizontally scrolling row and was clipped at the bottom. Fixed with `py-2.5 -my-2.5` on that row (Validation and Business Builder `py-2 -my-2`): the row's clip box grows, the layout does not move. Re-walked: pass.
2. **Business Builder at 1440, first pass:** misses on chips that had to be scrolled into view. A static re-check with the row at rest shows every visible icon's hit box answers at +/-20px; the miss was the row still scrolling when the script measured. Re-walk with a settle wait: 12/12.
3. **Business Builder at 375, first pass:** one tap ("Pricing") did not open. The tooltip closed on any scroll event anywhere on the page. Fixed: only a scroll of the page or of an element that contains the icon closes it, plus a unit test. Re-walked: 12/12.

## Evidence

| File | Shows |
| --- | --- |
| `hub-tab-hints-walk-evidence/1440-hover-smoke-tests.png` | Real mouse hover on Smoke tests: tooltip below the chip |
| `hub-tab-hints-walk-evidence/1440-pointer-left-hidden.png` | Pointer moved away: tooltip gone |
| `hub-tab-hints-walk-evidence/1440-keyboard-tab-overview.png` | Real Tab key onto the Overview icon: tooltip shown |
| `hub-tab-hints-walk-evidence/375-tap-assumptions.png` | 375: tap on the Assumptions icon, tooltip clamped inside the screen, page still Smoke tests |

## Not covered

- A physical touch screen. 375 used the browser's mobile emulation; the scripted pass sent touch-type pointer events, the real-input check sent a mouse click.
- Screen reader output. The button has `aria-label="What is <tab>?"` and `aria-describedby` pointing at the tooltip (unit-tested), but no screen reader was run.
- Smoke tests showed a "Please check the highlighted fields." banner for this fresh workspace. It is in the page body, not the tab row this change touches; not investigated here.
