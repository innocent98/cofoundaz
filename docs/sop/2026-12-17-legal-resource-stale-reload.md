# SOP: Legal re-walk fixes (2026-12): late save undoing a filter, request card tap target

**What shipped.** (1) `hooks/useLegalResource.ts`: `reload()` now refetches with the loader that is current when it is
called, not the one from the render that created it. (2) The Advisor requests phone card link is 44px tall. PR: `fix/legal-resource-stale-reload` to `develop`. Found by the
full Legal re-walk 2026-12 (`docs/checklist/legal-rewalk-2026-12.md`).

## Why
Every Legal list (IP tracker, Compliance, Advisor requests, Contract review) loads through this hook, and every save
calls `resource.reload()` from its `onSaved` handler. That handler holds the `reload` of the render it was created in.
If the user changes a filter while the save is still in flight, the save then refetched with the **old, unfiltered**
loader, and because it was the newest run its rows replaced the filtered ones. Seen live on IP tracker: Type = Patent
showed the trademark too, until the next filter change.

Second finding: at 375 the Advisor requests list's phone cards open a request through the subject link, which was
24px tall, below the 44px touch rule (the earlier walk did not measure links inside list cards).

## How
`reload` reads the newest `run` from a ref (updated in an effect), so it is also stable across renders. The cancel
token logic is unchanged: an older run's answer is still dropped. The request card link gets `min-h-11 inline-flex
items-center`.

## What's involved
| File | Change |
|---|---|
| `hooks/useLegalResource.ts` | `latestRun` ref; `reload` reads it |
| `app/(dashboard)/legal/requests/page.tsx` | phone card subject link 44px tall |
| `app/(dashboard)/legal/requests/requests-pages.test.tsx` | asserts `min-h-11` on that link |
| `hooks/useLegalResource.test.tsx` | new: a reload held from before a filter change refetches with the current filter; reload is stable. Both fail on the old hook |

## Verification
The two new tests (fail before, pass after); typecheck; lint; the Legal mobile-layout and requests page tests. The
re-walk's IP filter check passes after the fix.

## Operate / roll back
FE only; revert the PR.

## Follow-ups
None.
