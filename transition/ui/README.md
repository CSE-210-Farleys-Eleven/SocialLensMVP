# ui: contract

Owner: Yinuo (issue #13). Design and user stories: [`SPEC.md`](SPEC.md). Source of truth for types: [`src/ui/ports/`](../../src/ui/ports/) and the presenters in [`src/ui/present/`](../../src/ui/present/). Public entry point: [`src/ui/index.ts`](../../src/ui/index.ts).

The previous contract (`UiInputs` → `DashboardModel`) is archived in [`archive/v1-dashboard-model/`](archive/v1-dashboard-model/README.md) and is **not used by the current version**.

## What the ui module does

It turns what other modules supply into every word, number and label the SocialLens pages show. It also runs the app's state: sign-in, reading, cancel, demo mode and switching accounts. It is framework-free TypeScript. The React renderer lives in `web/` and imports only `src/ui/index.ts`. The entry wiring is in `web/src/shell/`, and the read chain is the [`pipeline`](../pipeline/README.md) module.

```
 auth ─┐                                  ┌─► SessionPort ─┐
 registry, adapters, normalize, analytics ┴─► LoaderPort  ─┤  (filled in web/src/shell/)
                                                           ▼
   src/ui/sources/ (translators) ──► ReadModel ──► src/ui/state/ ──► src/ui/present/ ──► web/ (prints)
```

## Input: what the UI needs (its ports)

The UI defines what it needs in its own terms. **Suppliers never see these types; a translator adapts each supplier to them.**

| Port | Kind | What it is |
|---|---|---|
| `ReadModel` | data | Facts about **one read of one account**: identity, collection counts, posting and engagement facts, problems, servers contacted. Facts only: values, statuses (`complete`, `partial`, `unknown`, `not-available`) and reason codes, never sentences. Additive: totals and denominators, never only averages. Plain JSON. |
| `SessionPort` | commands | `start`, `signIn`, `switchTo`, `signOut`, `subscribe`. Never rejects. |
| `LoaderPort` | commands | `load(did, signal, onStep)` → done, failed or cancelled. Never rejects; aborting the signal cancels. |
| `Clock` | commands | `now()`, injected so tests use a fixed time. |

**What we need from each module**, and how it is wired (spec §7):

| Module | The UI reads | Translator | Status |
|---|---|---|---|
| adapters | identity, coverage per collection, issues | `fromAdapterResult(result, { expectedDid, apps, endpoints })` | on `main`; wired |
| auth | signed-in accounts, active account, issues; the auth service | `snapshotFromAuth`, `createSessionPort(service)` | on `main`; wired through the app entry. Own input type, checked against auth's contract by the drift guard |
| registry | apps per account (names, supported, collections), issues | `appsFromRegistry(output, did)` | on `main`; wired through the pipeline. Own input type, checked against the registry's contract by the drift guard |
| analytics | activity summary, engagement totals and denominators, coverage | `fromAnalytics(result)` | on `main`; wired through the pipeline. Own input type, checked against analytics' contract by the drift guard |
| normalize | — | none: the pipeline passes its output to analytics | — |
| pipeline | one read's outputs from registry, adapters and analytics; its own issues | `assembleRead(read)`, `createLoaderPort({ pipeline, getSession })` | wired: real contract types |

Until a supplier is wired in, its part of the `ReadModel` is `null`, and pages say "Not available" with the reason, never 0.

**Who decides that a read failed.** The [pipeline](../pipeline/README.md) runs the modules and reports what each returned; it judges nothing. `assembleRead` makes the call the pages need: a read is shown as **failed** when the adapters did not run, their result is about no account or a different account, or there is a read error and either the repository could not be listed or every collection that was tried came back unknown. Anything else is a dashboard with the gaps labelled. Having nothing to count (an empty repository, or only apps SocialLens does not read) is never a failure.

**Drift guard.** `src/ui/sources/drift-guard.ts` fails the type check when a supplier's real contract type stops being accepted by its translator's input type (a field the UI reads is removed, renamed or retyped). It does not notice a supplier adding a new value to a field the UI types as `string`, such as a new issue code.

**If you change your module's output:** only that one translator in `src/ui/sources/` changes. Please mention the ui module in your PR so the translator can follow.

## Output: one typed view model per page and screen

Every string is final, user-facing text. The renderer prints it as given: no formatting, no rewording, no rules.

| Function | Page or screen | Stories |
|---|---|---|
| `presentOverview(reads)` | Overview | US-5 |
| `presentPrivacy(reads)` | What's public | US-6 |
| `presentActivity(reads)` | Activity (summary and posts per day, UTC) | US-7 |
| `presentEngagement(reads)` | Engagement | US-8 |
| `presentAccounts(reads)` | Accounts and what was read | US-9, US-3.1 |
| `presentStart`, `presentLoading`, `presentReadEnded`, `presentFrame` | Start, Loading, Read cancelled or failed, the banner, navigation, switcher and footer | US-1, US-2, US-4, US-10 |

Each page function takes the reads in scope (one or more accounts) and returns one section per account.

**Conventions a renderer relies on:**
- `code` fields hold technical detail (an NSID, a DID, an address); show them second, in a code style.
- `href` is set only for https links; link nothing else.
- Source text (post text, handles, supplier messages) is plain text, never markup.
- A chart's `points` are also its table; a `null` value is unknown: draw no bar, print "Unknown".

## State

`createWorkspaceStore()` plus `createWorkspaceActions({ store, session, loader, demo })`. This holds one read per signed-in account, read independently. Results are kept only for the account's current read: a replaced read, a cancelled read or a signed-out account's late result is dropped. Pages read data only through `activeRead(state)`. Demo mode reads through a demo `LoaderPort` and never mixes with live accounts.

## Rules the core enforces (each with tests)

- Unknown is never shown as 0. A capped count reads "At least N". A confirmed empty value reads "None", and an average over zero posts reads "No posts".
- Every number that is not complete says why and what to do next.
- Self-only: a result about any account other than the one requested is refused.
- No score, grade, rating or risk level. Metrics SocialLens cannot measure honestly are listed with reasons.
- No unexplained jargon in plain text; times say UTC.
- Supplier types appear only in `src/ui/sources/`, and page presenters never import each other (`src/ui/structure.test.ts`).
- Every Must scenario tagged `[T]`, `[P]` or `[S]` in the spec has a test at its layer, checked by the same structural test.

## How to add something

- **A statistic from an existing supplier:** add its field to that supplier's translator input; add a fact to `ReadModel` if needed; add a glossary entry; show it in the page presenter. Write the presenter test first, naming the scenario id.
- **A page:** add one presenter file and one React page file, plus one navigation entry (spec §5.2). It must not import another page.
- **A new supplier:** add one translator in `src/ui/sources/` with a local input type, and wire it in the composition root.

## Samples

`SAMPLE_READS` holds five synthetic scenarios as `ReadModel`s: `complete`, `partial` (capped and failed reads, hostile text, a non-https address), `empty` (confirmed zeros) `two-accounts`, and `investigation` (a long activity history, handle changes, skipped collections, and uneven engagement coverage). They use only `did:plc:fixture…` and `*.fixture.test` identities, and demo data contacts no server.

## Commands

```
npm run check     # typecheck + module boundaries + all tests (includes src/ui)
npm test          # tests only
```
