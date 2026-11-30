# ARCHIVED: ui contract v1 (DashboardModel)

> **Not used by the current version of SocialLens.** Archived on 2026-11-29 (task T17). Nothing here is compiled, tested, exported or imported. The current contract is [`transition/ui/README.md`](../../README.md), and the design is [`transition/ui/SPEC.md`](../../SPEC.md).

## What this was

The first version of the `ui` module core, built bottom-up from the analytics output (PR #22, 2026-11-24/25):

- **Input `UiInputs`:** one object built directly from other modules' types: adapters' `IdentityItem`, `CoverageEntry` and `AdapterIssue`, plus copies of unmerged PRs' types in `temporary/`.
- **Output `DashboardModel`:** a generic widget format (views → sections → widgets: `metric`, `chart`, `table`, `facts`, `note`, `observation`), plus `isKnownWidget` for forward compatibility.
- **Samples:** `SAMPLE_SCENARIOS`, as `UiInputs`.

## Why it was replaced

The spec-first rebuild (SPEC.md, 2026-11-28) changed three things:

1. **Coupling.** `UiInputs` was shaped by other modules' types, so a supplier change rippled into the UI. Now the UI owns its input (`ReadModel` in `src/ui/ports/`), and one translator per supplier is the only code that sees supplier types (`src/ui/sources/`).
2. **Output.** A React renderer works better with one typed view model per page than with a generic widget format it has to interpret (spec Q3, decided 2026-11-28). The presenters are in `src/ui/present/`.
3. **Interaction.** The old contract modelled a static page. The app's state (sign-in, reads, cancel, demo, switching accounts) is now in `src/ui/state/`.

## What carried over

Every rule here was carried into the new code or deliberately changed; the commit messages list each assertion:

| Old | Now |
|---|---|
| Honesty rules: unknown is never 0, "At least N", https-only links, no score | `src/ui/present/words.ts`, the page presenters, and their tests |
| Number and date formatting | `src/ui/present/format.ts` (minus `statusTextFor`, below) |
| Glossary | `src/ui/present/glossary.ts`; its checks are in `glossary.test.ts` |
| Activity summary, timeline, engagement, identity and coverage mappers | `present/activity.ts`, `engagement.ts`, `privacy.ts`, `accounts.ts` (T14a–T16) |
| Demo-mode detection | `src/ui/sources/adapters.ts` (`origin`) |

**Deliberately changed:**
- A confirmed empty value reads **"None"**, not "0" plus "Observed zero" (spec US-11.1). That is why `statusTextFor` and `STATUS_TEXT` were moved here from `format.ts` (`present/format-status-v1.ts`).
- A missing analysis reads **"Not available"** with its reason, not "Unknown" (US-5.3).
- An unknown collection shows a friendly name, with its id as technical detail (US-14.3).

## Contents

| File | Was |
|---|---|
| `contract.ts` | `src/ui/contract.ts`: `UiInputs`, `DashboardModel`, widget types |
| `widgets.ts` | `src/ui/widgets.ts`: `isKnownWidget` |
| `temporary/*.ts` | `src/ui/temporary/`: copies of unmerged PRs' types |
| `samples/samples-v1.ts` | `src/ui/samples/index.ts`: `SAMPLE_SCENARIOS` |
| `present/metric.ts` | metric-widget builder |
| `present/format-status-v1.ts` | `statusTextFor` and `STATUS_TEXT`, from `format.ts` |
| `*.test.archived.ts` | the old tests, renamed so the root `vitest` does not collect them |
| `README-contract-v1.md` | the old `transition/ui/README.md` |

The old mappers (`present/activity.ts`, `timeline.ts`, `engagement.ts`, `identity.ts` before T14a–T16) were rewritten in place or deleted. Their history is in git (`git log --follow`).
