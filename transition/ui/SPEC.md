# Spec: SocialLens frontend (`ui` module)

Owners: Yinuo, ex188 (issue #13); Yinuo builds all parts for now (Q6). Status: **draft v2 for review** (2026-11-28). Branch: `ui/dashboard`.
Replaces the bottom-up plan in `tasks/plan.md`. The contract in [`README.md`](README.md) will be rewritten from this spec once it is approved.

**Changes in v2:**
- several accounts are the default case (§5.3, US-13)
- per-page conventions (§5.2)
- reason codes instead of sentences in the read model (§6)
- stale-result scenarios (US-3.3, US-4.5)
- an acceptance test catalogue written before code, including agent checks in the browser (§10)
- a visual design track (§8)
- a first-time-user story (US-14)
- one mergeable PR per slice (§12)

## Assumptions (correct these before approval)

1. Final demo in **1–2 weeks** (by about 2026-12-12). Stories are tagged **Must** (in the demo), **Should** (if time allows) or **Later**.
2. The demo uses **live Bluesky sign-in**. Synthetic demo mode stays, for reviewers without an account and for tests.
3. The renderer is **React + Vite**. Adding these dependencies needs the team's OK ([AGENTS.md](../../AGENTS.md)).
4. The Overview gives **balanced** weight to "what's public about me" and "what I've done".
5. ~~The UI side owns the composition root.~~ **Changed 2026-12-09:** the read chain (registry → adapters → normalize → analytics) is its own module, [`pipeline`](../pipeline/README.md); the UI consumes it through a translator like any other supplier. `web/src/shell/` only hands the real modules to the pipeline and the pipeline and auth to the UI's ports.
6. **Several signed-in accounts are the normal case.** One account is just the smallest case. The demo shows one account at a time with a switcher; a combined "All accounts" view is a Should.
7. The tool is self-only, read-only and stores nothing, and unknown is never shown as 0 (AGENTS.md). Not restated in every story.

---

## 1. Objective

A Bluesky user signs in as themselves, with one or more accounts, and learns in plain language **what their public AT Protocol data reveals** (identity, records anyone can list, blocks, other apps' data) and **what they have done** (posting activity, engagement). Every number is honest about what was and wasn't read.

Users:
- **A Bluesky user** (primary). Not a developer, and knows nothing about AT Protocol. Must be able to use the app without help (US-14).
- **A course reviewer or teammate.** Wants to see it work without an account (demo mode) and check that it is honest.

Success: in the demo, someone signs in with a real account and, within one screen, sees their identity, how many public records of each kind they have, the public-blocks warning, and their posting activity. No unknown value appears as 0. First-time users complete the usability tasks without help (§13).

---

## 2. Glossary (the UI's own terms)

These words mean exactly this in UI code, tests and on screen. Translators (§7) convert suppliers' terms into these.

| Term | Meaning |
|---|---|
| **Account** | An AT Protocol identity (DID) the user proved they own by signing in. Self-only. |
| **Workspace** | All signed-in accounts and the read state of each. |
| **Scope** | The accounts the current page shows: the active account, or all accounts (Should). |
| **Read** | One load of one account's public data at one moment (`readAt`). The unit of `ReadModel`. |
| **Collection** | One kind of record in a repository (likes, blocks, …). Shown by a friendly name. The technical id (NSID) is secondary detail. |
| **Count** | A number with its status and reason code. |
| **Status** | `complete` · `partial` · `unknown` · `not-available`. |
| **Reason code** | Why something is partial, unknown or not available (`record-cap`, `read-error`, `cancelled`, `not-indexed`, `no-supplier`, `analysis-failed`, `not-checked`, `not-read`). A code, never a sentence. |
| **Observation** | A privacy finding with evidence, source, limitation and action. |
| **Problem** | A user-safe issue reported by any supplier. |
| **Port** | An interface the UI owns (§6). |
| **Translator** | Code in `src/ui/sources/` that converts one supplier's output into UI types. Not called "adapter", because `adapters` is a module name in this repo. |
| **Fact vs words** | Translators and the read model carry **facts** (values, statuses, codes). Presenters turn facts into **words**. Nothing else writes user-facing text. |

---

## 3. User stories

Each scenario has an id (`US-n.m`) and tags saying how it will be proven. The tags are explained in §10. Tests are written from these scenarios **before** the code that makes them pass.

### Entry and session

**US-1 First visit — Must.** As a visitor, I want to understand what SocialLens does and choose how to start.
- **US-1.1** Given I'm signed out, when I open the app, then the Start screen shows what will happen in three steps, a sign-in form and the demo choices. `[C][E][A]`
- **US-1.2** The only handle field in the whole app is the sign-in field. Nothing offers to analyse an account I haven't signed into. `[C]`

**US-2 Sign in — Must.** As a Bluesky user, I want to sign in with my handle so the app can prove the account is mine.
- **US-2.1** Given I type my handle and press Sign in, then before I leave the app I see which server will see my handle and that tokens stay in this browser, and then I'm sent to my provider. `[S][C][H]`
- **US-2.2** Given I come back from the provider, then I'm signed in and the read starts without another click. `[S][I][H]`
- **US-2.3** Given sign-in fails (invalid handle, cancelled, network, expired callback), then I see the reason in plain words and can try again. The page is never blank. `[T][P][C]`
- **US-2.4** Given the browser blocks the storage sign-in needs, then I'm told live sign-in is unavailable here and that the demo still works. `[S][C]`

**US-3 Session lifecycle — Must.** As a signed-in user, I want to sign out and know my data is gone.
- **US-3.1** When I sign out of an account, then everything shown about it disappears at once, and the app says nothing was deleted from my account. `[S][I][E]`
- **US-3.2** Given a session expires or is revoked (including in another tab), then that account's data disappears and I'm asked to sign in again. `[S][I]`
- **US-3.3** Given a read is still running for an account that is then signed out, when its result arrives, then it is discarded and never shown. A read for an account I merely switched away from finishes and is kept under that account, never shown under the active one (US-13.1, US-13.2). `[S][I]`

### Reading

**US-4 Read my data — Must.** As a signed-in user, I want to see the read progressing and be able to stop it.
- **US-4.1** While reading, I see the current step in words ("Finding your apps", "Reading your records", "Organising posts", "Calculating") and "step k of n". `[S][C][A]`
- **US-4.2** When I press Cancel, then the read stops and I see "Read cancelled. Nothing was kept." and "Read again". `[S][I][E]`
- **US-4.3** Given the read fails completely, then I see what failed, "Nothing was kept from this attempt." and "Try again". `[S][I][C]`
- **US-4.4** Given some collections fail and others succeed, then the dashboard shows what was read, labels the rest partial or unknown, and doesn't fail the whole read. `[T][P][I]`
- **US-4.5** Given a read is running, when I start a new read for the same account, then the old read is stopped and its result discarded. `[S][I]`

### Dashboard pages

**US-5 Overview — Must.** As a user, I want one screen that answers "what's public about me and what have I done".
- **US-5.1** I see my identity line, a public-records summary (the total, then the top kinds), a posting headline (posts in the read, originals vs replies), up to three privacy highlights linking to What's public, and a coverage line ("k of n collections read completely", linking to Accounts). `[P][C][A]`
- **US-5.2** Given I have at least one block record, then the Overview shows the blocks highlight with the same count and wording as What's public. `[P]`
- **US-5.3** Given analysis failed but records were read, then the public-records part still shows, and the posting part says it isn't available because analysis failed. `[P][C]`

**US-6 What's public about me — Must (6.5 Later).** As a user, I want to see what anyone can learn from my public repository.
- **US-6.1** An identity card: handle and whether it's confirmed, account id (DID), hosting server, creation date, past handles. A missing piece reads "Unknown", never blank. `[T][P]`
- **US-6.2** Record counts per collection, grouped by app. Each row has a friendly name first and the technical id second, a count with its status ("At least N" when the read hit its limit), and one line on what anyone can see from it. `[T][P][C]`
- **US-6.3** Given block records exist, then a card says blocks are public, how many there are, and what I can do. `[P][C]`
- **US-6.4** Collections from apps SocialLens doesn't analyse are listed by name as "present, not analysed". `[T][P]`
- **US-6.5 (Later, cut 2026-11-28)** Each observation shows evidence (count, earliest and latest date), an official source link, a limitation and an action. This needs per-record dates (Gap G-4). `[P][C]`
- **US-6.6** No score, grade or "risk level" appears anywhere. `[P][C]`

**US-7 Activity — Must.** As a user, I want to see when I posted.
- **US-7.1** A posts-per-day (UTC) chart and the same data as a table. Days the read didn't cover show as unknown, not 0. Undated posts are counted in the total and explained. `[P][C]`
- **US-7.2** Given the post read was partial, then the page says so and why. `[P]`
- **US-7.3 (Later)** Hours, weekdays, streaks, week over week (Gap G-5).

**US-8 Engagement — Must.** As a user, I want to see how people reacted to my posts, honestly.
- **US-8.1** Totals and averages for likes, reposts, replies and quotes, each with its denominator ("3 of 50 posts read had a known like count"). `[T][P]`
- **US-8.2** The sentence "This is not an engagement rate", and the metrics SocialLens deliberately doesn't show (reach, impressions, follower growth) with reasons. `[P][C]`
- **US-8.3 (Later)** Top posts (Gap G-5).

**US-9 Accounts and what was read — Must.** As a user, I want to know exactly what the app read and contacted.
- **US-9.1** For each account: one row per collection read (complete, partial or failed; count; reason), the problems (errors first), the servers contacted, and when it was read (UTC). `[T][P][C]`
- **US-9.2** "Read again" and "Sign out" work for each account. `[S][I][E]`

### Cross-cutting

**US-10 Demo mode — Must.** As a reviewer, I want to try the app without an account and never mistake demo data for real data.
- **US-10.1** When I choose a demo scenario (complete, partial, empty, two accounts), then every screen, including Loading, shows a non-dismissible "SYNTHETIC DEMO" banner, and "Leave demo" returns me to Start. `[C][E]`
- **US-10.2** The demo uses the same screens as live data, behind the same ports. Only the data source differs. `[I]`

**US-11 Honest numbers — Must.**
- **US-11.1** Unknown reads "Unknown", a capped count reads "At least N", a confirmed empty reads "None", and an average over zero posts reads "No posts". Never 0 for unknown. `[P]`
- **US-11.2** Post text, handles and URIs are shown as text, never as markup. Links are https only. `[P][C]`
- **US-11.3** Every time says UTC. `[P]`

**US-12 Accessible — Must.**
- **US-12.1** Every screen and control can be reached with the keyboard. `[C][E]`
- **US-12.2** Focus moves to the page heading when the page changes. `[C]`
- **US-12.3** Every chart has a table with the same data. `[C]`

**US-13 Several accounts — Must for the design and the switcher; Later for the combined view.**
- **US-13.1** Given I signed into two accounts, then I can switch between them. Each account is read independently, and one failing doesn't affect the other. `[S][I]`
- **US-13.2** Switching never shows one account's data under another account's name. `[S][C]`
- **US-13.3** Every page renders correctly with one and with two accounts in scope. `[P][C]`
- **US-13.4 (Later, cut 2026-11-28)** An "All accounts" scope follows the combining rules (§5.3). Identity cards stay one per account, the read-time range is shown, and a note explains that interactions between my own accounts are included. `[P][C]`

**US-14 First-time user — Must.** As someone who knows nothing about Bluesky internals, I can use every part of SocialLens without help.
- **US-14.1** Start explains the app in three steps (sign in → we read your public data → you see what's public) and offers the demo as the no-risk option. `[C][A]`
- **US-14.2** Every section has a one-line "what this shows" and an info control that gives the definition and why it matters. `[P][C]`
- **US-14.3** No unexplained jargon: labels never show a raw NSID, DID or PDS on its own. The plain name comes first and the technical detail second. `[P]` (automated scan of all presenter output)
- **US-14.4** Every empty, partial, unknown and failed state says what to do next. `[P]`
- **US-14.5** Every control has a visible label, and hints are visible rather than shown only on hover. `[C]`
- **US-14.6** Fresh users complete at least 4 of 5 demo tasks without help (§10.4). `[H]` (with an early `[A]` proxy)

---

## 4. Screens

| Screen | Shown when | Stories |
|---|---|---|
| **Start** (three steps, sign-in form, demo choices) | no account signed in, not in demo | US-1, US-2, US-14 |
| **Loading** (steps, Cancel) | the active account's read is running | US-4 |
| **Read failed / cancelled** | the active account's last read failed or was cancelled | US-4 |
| **Dashboard**: pages Overview · What's public · Activity · Engagement · Accounts | the active account has a finished read (full or partial) | US-5 to US-9, US-13 |
| Frame: header, demo or live banner, account switcher, footer ("Times are UTC") | always | US-3, US-10, US-13 |

---

## 5. Architecture

### 5.1 Layers (capability map)

Dependencies point one way. The ids are stable and used by the plan and tasks.

| Id | Responsibility | Depends on | Location |
|---|---|---|---|
| `ui-ports` | UI-owned types: `ReadModel` (facts for one read) and the command ports (`SessionPort`, `LoaderPort`, `Clock`). No supplier types. | — | `src/ui/ports/` |
| `ui-sources` | Translators, one per supplier: supplier output → `ReadModel` facts. The only code that imports other modules' types (type-only). | `ui-ports`, supplier contracts (types) | `src/ui/sources/` |
| `ui-present` | Pure functions: reads in scope → one view model per page. Owns **every user-facing word** and every honesty rule. | `ui-ports` | `src/ui/present/` |
| `ui-state` | Workspace state machine: per-account reads, active account, scope, active page, demo vs live. Actions call the command ports. | `ui-ports` | `src/ui/state/` |
| `ui-web` | React components and pages. Renders view models and dispatches actions. No rules and no wording. Styles come only from design tokens (§8). | `ui-present`, `ui-state` | `web/src/` (proposed) |
| `app-shell` | Composition root: builds the live and demo `SessionPort` / `LoaderPort` from auth, registry, adapters, normalize, analytics and the translators; injects the clock; `main.tsx`. | everything | `web/src/shell/` (proposed) |

Build order: `ui-ports` → `ui-sources`, `ui-present`, `ui-state` (in parallel) → `ui-web` → `app-shell`.

`web/` sits outside `src/` because the root `tsconfig` has no JSX, root `vitest` would collect `.tsx` tests, and `scripts/check-boundaries.mjs` forbids the runtime cross-module imports that only the composition root needs. `web/` has its own `package.json`. The root `npm run check` keeps covering `src/ui/` unchanged.

```
          auth ─┐
      registry ─┤        (runtime calls, app-shell only)
      adapters ─┼──► app-shell ──► LoaderPort / SessionPort ──► ui-state ──► ui-web
     normalize ─┤         │                                        ▲
     analytics ─┘         └─ ui-sources (translators) ──► ReadModel ┘ via ui-present
```

### 5.2 Pages: separate concerns, no extra coupling

Each page is one file per layer, named the same in each:

| Page | `ui-present` | `ui-web` |
|---|---|---|
| Overview | `present/overview.ts` | `pages/OverviewPage.tsx` |
| What's public | `present/privacy.ts` | `pages/PrivacyPage.tsx` |
| Activity | `present/activity.ts` | `pages/ActivityPage.tsx` |
| Engagement | `present/engagement.ts` | `pages/EngagementPage.tsx` |
| Accounts | `present/accounts.ts` | `pages/AccountsPage.tsx` |

**A page owns:** its view-model type, presenter, page component, tests, page-local UI state (sorting, expanded rows, chart/table toggle), and its own rule for several accounts.

**Rules (there is no page abstraction or registry):**
1. **Pages never import each other.** The Overview reads the `ReadModel` and shared helpers, like any other page. Enforced by a test over `src/ui/present/` and `web/src/pages/`.
2. **Shared code holds only what 2+ pages use:**
   - formatting and status words
   - the glossary
   - base components
   - **derived facts** (`present/derive/`, e.g. `blocks.ts`, so the Overview and What's public can't disagree)
   - the combining rules (`present/combine.ts`)
3. **`ui-state` holds only app-level state:** screen, active account, scope, active page and reads. Page-local state stays inside the page component.
4. **Navigation is a plain array** of `{ id, title }`.

Adding a page touches only its two files, their tests and one navigation entry. Reviewers check this.

### 5.3 Several accounts

- `ReadModel` describes **one read of one account**. The `Workspace` (in `ui-state`) holds one entry per signed-in account with its own read state, so reads are independent (US-13.1).
- Every presenter takes the reads in scope, `readonly ReadModel[]` (length ≥ 1). One account is not a special code path.
- `ReadModel` carries **additive facts only**: totals and denominators, never just averages. Presenters compute averages, so combining stays correct.

**Combining rules** (`present/combine.ts`, used only by the "All accounts" scope):

| Reads | Combined |
|---|---|
| all complete | sum, complete |
| any partial | sum, partial ("At least N") |
| some unknown, some known | sum of known, partial ("At least N"). Valid because counts can't be negative |
| all unknown | unknown |
| averages | summed totals ÷ summed denominators |
| read times differ | the range: "read between … and … UTC" |

**Per account, never combined:** identity cards, and the Accounts page rows. Any cross-account statistic beyond sums (combined streaks, overlap) is analytics' job (Gap G-7).

---

## 6. Ports (owned by the UI)

The UI defines what it needs in its own words. Suppliers never see these types. Everything is plain JSON except the port interfaces.

```ts
// src/ui/ports/read-model.ts — facts about one read of one account. No user-facing sentences.
export type Status = 'complete' | 'partial' | 'unknown' | 'not-available';
export type ReasonCode =
  | 'record-cap' | 'read-error' | 'cancelled' | 'not-indexed'
  | 'no-supplier' | 'analysis-failed' | 'not-checked' | 'not-read';
export interface Count { value: number | null; status: Status; reason: ReasonCode | null }

export interface ReadModel {
  did: string;
  origin: 'live' | 'demo';
  readAt: string;                                   // ISO, UTC
  subject: {
    handle: string | null;
    handleCheck: 'confirmed' | 'not-confirmed' | 'not-checked';
    pdsOrigin: string | null;
    createdAt: string | null;
    pastHandles: { handle: string; firstSeenAt: string }[] | null; // null = unknown
  };
  collectionTotal: Count;                           // unknown when the repository could not be listed, so
                                                    // an empty `collections` never reads as an empty repository
  collections: { nsid: string; appId: string; appName: string | null; analysed: boolean | null; count: Count }[];
  // appName / analysed come from the registry (AppInfo); null until it is available, and presenters then show appId.
  posting: PostingFacts | null;                     // null = analytics did not run or failed
  engagement: EngagementFacts | null;               // totals + denominators, no averages
  observations: ObservationFacts[] | null;          // null = no supplier yet (Gap G-4)
  problems: Problem[];
  contacted: { role: 'hosting-server' | 'account-directory' | 'public-index'; origin: string }[];
                                                    // servers this read contacted, by what they are; empty for demo data
}
export interface Problem { severity: 'error' | 'warning' | 'info'; code: string; where: string | null; detail: string; retryable: boolean }
export interface AppInfo { appId: string; appName: string; analysed: boolean; collections: string[] } // from the registry translator

// src/ui/ports/commands.ts — what the UI asks the outside world to do
export interface Clock { now(): string }            // injected; tests use a fixed clock
export interface SessionPort {
  start(): Promise<SessionSnapshot>;                // never rejects
  signIn(handle: string): Promise<Problem | null>;  // null = navigating to the provider
  switchTo(did: string): SessionSnapshot;
  signOut(did: string): Promise<SessionSnapshot>;
  subscribe(listener: (s: SessionSnapshot) => void): () => void;
}
export interface SessionSnapshot {
  status: 'signed-out' | 'signed-in' | 'unavailable';
  accounts: { did: string; handle: string }[];
  activeDid: string | null;
  problems: Problem[];
}
export interface LoaderPort {
  /** One account per call. Never rejects. Cancel and supersede via the signal. */
  load(did: string, signal: AbortSignal, onStep: (s: LoadStep) => void): Promise<LoadOutcome>;
}
export interface LoadStep { id: 'accounts' | 'reading' | 'organising' | 'calculating'; index: number; total: number }
export type LoadOutcome =
  | { kind: 'done'; model: ReadModel }
  | { kind: 'failed'; problem: Problem }
  | { kind: 'cancelled' };
```

`problems[].detail` is the supplier's own user-safe message, shown as quoted text, like post text. The presenter chooses the headline wording from `code`.

`ui-state` tags each `load` call with the account and a request id, and drops any outcome that is not from the account's current read: one replaced by a newer read (US-4.5), one cancelled (US-4.2), or one for an account that was signed out (US-3.3). Results are stored per account, so switching accounts never discards or mislabels a read. Implemented in [`src/ui/state/`](../../src/ui/state/) (T5a): a pure reducer over plain-JSON state, plus a read controller that holds the `AbortController`s.

The session, demo mode, scope and page (T5b) live in the same state:
- **On-demand reads:** a read starts for the account on screen when it has none: after sign-in (US-2.2), after switching (US-13.1), and on entering the demo. Other signed-in accounts are read when first shown.
- **Demo mode:** shows the scenario's accounts through a demo `LoaderPort`. The live session is kept aside in `session`, so live and demo accounts never mix, and leaving the demo restores the live accounts and keeps no demo data.
- **Page and scope:** switching accounts keeps the page; entering or leaving the demo resets it to the Overview.
- **Pages read data only through `activeRead(state)`,** so they can only ever show the active account's own read (US-13.2).

`PostingFacts`, `EngagementFacts` and `ObservationFacts` are defined in [`src/ui/ports/read-model.ts`](../../src/ui/ports/read-model.ts) (T2), which is the source of truth for every type in this section. Engagement metrics carry `total` and `measuredPosts` only; presenters compute averages. A compile-time check in `ports.test.ts` rejects functions, `Date`, `Map`, `Set` and optional properties in any port type.

---

## 7. Translators and the other modules

| Supplier | What it gives | Translator → port | On `main`? |
|---|---|---|---|
| **auth** (PR #23) | `AuthState`, `AuthService` | `sources/auth.ts`: `AuthState` → `SessionSnapshot`, `AuthIssue` → `Problem`. The live `SessionPort` wraps `AuthService`. | No |
| **registry** (PR #21) | `AccountsRegistryOutput`: apps per repo, display names, `AdapterRequest` | `sources/registry.ts`: app grouping and names for `collections[]` | No (changes requested) |
| **adapters** | `AdapterResult`: identity, coverage per collection, issues | `sources/adapters.ts`: `fromAdapterResult(result, { expectedDid, apps, endpoints })` → `{ kind: 'facts', facts }` (`subject`, `collectionTotal`, `collections`, `problems`, `readAt`, `origin`, `contacted`) or `{ kind: 'unusable', problem }`. It refuses a result about any account other than `expectedDid` (self-only). `AppInfo` is a UI type the registry translator produces, so the two translators stay independent; `endpoints` come from the shell's adapter configuration, for "servers contacted" | **Yes** |
| **normalize** (PR #19) | `NormalizeResult` | **None.** Intermediate: the loader passes it to analytics, and the UI never sees it. | No (approved) |
| **analytics** (PR #20) | `AnalyticsResult`, `analyzeInWorker` | `sources/analytics.ts`: `posting`, `engagement` | No |
| **privacy observations** | — | none until a supplier exists | No module |

The live loader runs, per account: `registry.loadAccounts(session)` → `adapters.collect(request, { context: { signal } })` → `normalize` → `analyzeInWorker` → translators → `ReadModel`. A supplier that hasn't run gives `null` (or `reason: 'no-supplier'`), and the pages say "Not available".

**Each translator is a wrapper around one supplier, so the UI never waits on, merges or reshapes another module.**
- **Before the supplier is on `main`,** the wrapper declares a small local input type listing only the fields the UI reads. It is written from the supplier's open PR, and kept in the wrapper's own file.
- **When the supplier changes its PR,** only that file changes.
- **When the supplier merges,** the local type is replaced by one `import type` line from its `contract.ts`, and TypeScript shows any mismatch in that same file.
- **Running code** (auth's service, analytics' `analyze`) reaches the UI only through functions injected at the composition root, behind the loader and session ports. The real functions are wired in as each supplier merges.
- **Until a supplier is wired in,** its part of the read model is `null` (`no-supplier`), and pages say so honestly. The demo implementations fill every port.

**Wrapper status (2026-11-28, T23/T24):**
- **adapters:** on `main`; `sources/adapters.ts` imports its contract types.
- **auth** (`sources/auth.ts`): `snapshotFromAuth`, plus `createSessionPort(service)`, which wraps the running service and never rejects. Written from PR #23 @ `0dc1ab9`.
- **registry** (`sources/registry.ts`): `appsFromRegistry(output, did)`, which gives unknown apps (`null`) when the repository was not listed, and self-only. Written from PR #21 @ `cb667aa`.
- **analytics** (`sources/analytics.ts`): `fromAnalytics(result)`, which keeps totals and denominators only. Written from PR #20 @ `a49eda8`.
- **Shared:** `sources/reasons.ts` maps coverage reasons the same way for every translator.
- **On merge:** each of the last three swaps its local input type for one `import type` line, and its real function is wired into the composition root.

### Gaps to raise with other modules

| # | Gap | Who | Needed by | Proposal |
|---|---|---|---|---|
| G-1 | No owner for the composition root | team | all live stories | Closed 2026-12-09: the chain is the `pipeline` module; the entry wiring is `web/src/shell/` (Assumption 5) |
| G-2 | `collect()` has no progress callback | adapters | US-4.1 | Progress per step only (4 steps). Per-collection progress is Later |
| G-3 | OAuth client metadata for a non-loopback demo URL | auth | US-2 | Demo on `http://127.0.0.1:<port>` (loopback client), unless it must be hosted |
| G-4 | Per-record dates and observations for likes, follows, blocks and lists | nobody | US-6.5 | Must-level US-6 uses coverage counts only. Dated observations need a privacy module (owner to be decided) |
| G-5 | Hours, weekdays, streaks, top posts | analytics | US-7.3, US-8.3 | Ask analytics; otherwise drop |
| G-6 | Timeline gap rule (complete and no undated posts → 0) | ui | US-7.1 | **Fixed in T14a** (`present/activity.ts`): a missing day is 0 only after a complete read with every post dated; otherwise unknown |
| G-7 | Cross-account statistics beyond sums | analytics | US-13.4 and later | The UI combines additive facts only; anything new goes to analytics |

---

## 8. Experience design

### 8.1 Visual design (a separate track)

Visuals are a separate concern from structure:
- **Tokens:** colour, type scale, spacing, radius and elevation live as CSS variables in one file, `web/src/styles/tokens.css`.
- **Components:** use only those tokens.

Visual work then never touches logic, and logic work never touches visuals.

**Process:**
1. Review the existing work with the `/impeccable` skill:
   - `pdsls/`: an AT Protocol repo browser, the closest product
   - `SocialLens/`: our earlier prototype (`sociallens-demo.html`, `dist/styles.css`)
   - `Test_Module_SocialLens/src/styles.css`
2. Write `transition/ui/DESIGN.md`: direction, tokens, component looks, and how each status looks (complete, partial, unknown, empty, failed).
3. Build with the tokens.
4. Do a critique pass on screenshots of the built pages.

**Visual requirements:**
- **Status is never shown by colour alone:** the text label is always there (US-11).
- **Contrast** meets WCAG AA.
- **Layout** works from 375 px wide to desktop.
- **The demo banner** is impossible to miss.
- **Light theme first;** dark is Later.
- **No runtime requests to third parties:** fonts are self-hosted or system fonts, so the "servers contacted" list (US-9.1) stays true.

### 8.2 Friendliness

This is specified as US-14 and measured in §10.4. Help text (the "what this shows" lines, info texts, next steps) is presenter output: words owned by `ui-present` and tested like any other text, not hard-coded in components.

---

## 9. Tech stack, commands, structure

- TypeScript 5.6 and Node ≥ 20 (the root's). The core (`src/ui/`) has no dependencies and uses Vitest via the root.
- `web/`: React + Vite + Vitest + Testing Library + Playwright. Versions are the latest stable at install, pinned by `web/package-lock.json`. **The dependency list goes to the team before install.**
- Live sign-in uses auth's `createBrowserAuth` (PR #23).

```
npm run check                  # root: typecheck + boundaries + tests (covers src/ui)
npm --prefix web install
npm --prefix web run dev       # http://127.0.0.1:5173 (loopback, needed for OAuth)
npm --prefix web run check     # tsc + vitest (components, pages, shell integration) + vite build
npm --prefix web run e2e       # Playwright against the production build (vite preview on 127.0.0.1)
```

```
src/ui/
  ports/      read-model.ts, commands.ts
  sources/    auth.ts, registry.ts, adapters.ts, analytics.ts          (+ tests)
  present/    overview.ts, privacy.ts, activity.ts, engagement.ts, accounts.ts
              derive/ (shared facts), combine.ts, format.ts, glossary.ts, help.ts   (+ tests)
  state/      workspace.ts, actions.ts                                (+ tests)
  samples/    demo ReadModels: complete, partial, empty, two-accounts
  index.ts    the only import for web/
transition/ui/  SPEC.md (this), DESIGN.md (§8.1), README.md (contract, rewritten after approval)
web/
  src/shell/       main.tsx, live-loader.ts, live-session.ts, demo-loader.ts, clock.ts
  src/pages/       OverviewPage, PrivacyPage, ActivityPage, EngagementPage, AccountsPage
  src/screens/     Start, Loading, Failed, Frame
  src/components/  CountTable, MetricCard, BarChartWithTable, ObservationCard, InfoButton, Banner, …
  src/styles/      tokens.css, base.css
  e2e/             Playwright specs, one per Must story
```

**Reuse from the current branch:** `format.ts`, `glossary.ts`, the status and "At least N" logic in `present/metric.ts` (moved from `map/` in slice 0), the timeline logic (gap rule, day cap, axis thinning), the samples (rewritten as `ReadModel`s), and the honesty tests.

**Retired:** `UiInputs` (replaced by the ports), `src/ui/temporary/` (replaced by translators), and the generic widget format `DashboardModel` (Open Question 3). **Done in T17 (2026-11-29):** the old contract, its samples and tests, the old README contract, and the dead `statusTextFor` are archived in [`archive/v1-dashboard-model/`](archive/v1-dashboard-model/README.md). Every file there is labelled "not used by the current version"; none is compiled, tested or exported. `transition/ui/README.md` now documents the current contract.

---

## 10. Testing strategy and acceptance test catalogue

### 10.1 Principles

- **Facts are tested where facts are made, and words where words are made.** Translator tests assert values, statuses and reason codes. Presenter tests assert the exact text.
  ```ts
  // src/ui/sources/adapters.test.ts — US-6.2 (fact)
  it('US-6.2 Given the like read hit its cap, the like count is partial with reason record-cap', () => {
    const read = fromAdapterResult(result({ coverage: [cov('app.bsky.feed.like', 1000, false, 'record-cap')] }));
    expect(read.collections[0].count).toEqual({ value: 1000, status: 'partial', reason: 'record-cap' });
  });
  // src/ui/present/privacy.test.ts — US-6.2 (words)
  it('US-6.2 a capped like count reads "At least 1,000" with the limit explained', () => {
    const row = presentPrivacy([sample.partial]).counts.find(r => r.id === 'app.bsky.feed.like')!;
    expect([row.name, row.valueText, row.reasonText]).toEqual(['Likes', 'At least 1,000', 'Stopped at the 1,000-record limit.']);
  });
  ```
- **Assert what a user can observe.** Component and e2e tests query visible text and accessible roles, never view-model props or call order.
- **Control everything that varies:** a fixed `Clock`, fixture data, fake ports, no network.
- **Each test name starts with its scenario id,** so a failing test points back to a requirement.

### 10.2 Test kinds (the tags in §3)

| Tag | Kind | Where | Runs in |
|---|---|---|---|
| `[T]` | Translator unit | `src/ui/sources/*.test.ts` | root `npm run check` |
| `[P]` | Presenter unit (words, honesty rules, jargon scan, N = 1 and N = 2) | `src/ui/present/*.test.ts` | root |
| `[S]` | Workspace state machine with fake ports and clock | `src/ui/state/*.test.ts` | root |
| `[C]` | Component and page (visible text, roles, keyboard, focus, hygiene: no `innerHTML` or `dangerouslySetInnerHTML`) | `web/src/**/*.uitest.tsx` | `web` check |
| `[I]` | **Shell integration, offline:** the real live loader and session wired to adapters' `createFixturePipeline()`, a fake `AuthService` and a fixed clock. Covers sign-in → read → cancel / supersede / sign-out with no network | `web/src/shell/*.uitest.ts` | `web` check |
| `[E]` | End-to-end on the **production build** (demo mode) | `web/e2e/*.e2e.ts` | `web` e2e |

Files in `web/` never end in `.test.*` or `.spec.*`, because the root `vitest run` has no config and would collect them. This is the same convention as the root's `*.e2e.ts`.
| `[A]` | **Agent check in the browser** (§10.3) | checklist in the PR | each slice, before review |
| `[H]` | Human: the live sign-in walkthrough and the usability sessions (§10.4) | notes in the PR | slices 4 and 3/5 |

Structural tests:
- no imports between pages (§5.2)
- no supplier type imported outside `src/ui/sources/`
- every scenario id in §3 tagged `[T]`, `[P]`, `[S]`, `[C]`, `[I]` or `[E]` appears in at least one test name

### 10.3 Agent checks in the browser `[A]`

For each `[A]` scenario, the agent:
1. Starts the built app in the browser pane.
2. Walks the scenario.
3. Confirms the expected text and structure with `read_page`.
4. Takes screenshots at **1280 px and 375 px** wide.

Screenshots and a pass/fail per checklist line go into the PR. Agent checks cover layout, visual states and whether a page reads well as a whole. They never replace an automated test for a rule.

### 10.4 Usability (US-14.6)

Five tasks on the demo, for example:
1. "How many of your blocks are public?"
2. "Which of your data wasn't fully read, and why?"
3. "On which day did you post most?"
4. "What does 'At least 1,000' mean here?"
5. "Leave the demo."

- **Early proxy `[A]`:** a fresh subagent with no repo context, given only the URL and the tasks. It is a weak proxy and reported as one.
- **Real check `[H]`:** three classmates think aloud. Target: each completes **at least 4 of 5** tasks without help. Results are reported as observed, including misses, and what changed because of them.

---

## 11. Boundaries

- **Always:**
  - Work in `src/ui/` and `transition/ui/`, and in `web/` once approved.
  - Use `import type` from other modules' contracts only in `src/ui/sources/`.
  - Write a slice's scenario tests before its code.
  - Run the root and `web` checks and report real counts.
  - Keep restructuring commits separate from behaviour commits.
- **Ask first:**
  - creating `web/` (a top-level folder)
  - adding any dependency
  - adding a CI workflow for `web/`
  - editing another module or root config (`tsconfig`, `ci.yml`, `check-boundaries.mjs`)
  - changing a supplier's contract
  - hosting the demo publicly
  - running the usability sessions (check whether the course needs approval)
- **Never:**
  - analyse an account the user didn't sign into
  - write to any network
  - persist fetched records or analytics (auth's session storage is auth's concern)
  - log or display tokens
  - show unknown as 0
  - render source text as markup
  - load fonts, scripts or trackers from third-party origins at runtime
  - commit `.env` files, tokens or real account data

---

## 12. Delivery: small mergeable PRs

Each PR runs end to end, so a reviewer can try it, and merges when green. The repo squash-merges, so each PR becomes one commit on `main`. Inside a PR, commits follow: tests for the scenarios → code → evidence. Restructuring stays in separate commits. Work is ordered by what is **already on `main`**. Re-cut on 2026-11-28 for one person (Q6): 3 main PRs instead of 5, plus one small PR per supplier.

| PR | Slices | Content | Depends on |
|---|---|---|---|
| **#22** | 0–1 | Restructure; ports, adapters translator, workspace state; the presenters and wrappers that need no `web/` (all five pages, auth/registry/analytics wrappers on local input types); then `web/`, Start, Frame, Overview and What's public on demo samples; one `[E]` walkthrough and `[A]` checks | `web/` approved (Q1, Q2) for the React part only |
| **B** | 2–3 | Activity, Engagement and Accounts pages; old contract retired (with the README rewrite); a short `DESIGN.md` from the `pdsls` references, design tokens, help texts (US-14), one critique pass, usability check | #22 |
| **C** | 4–5 | Live sign-in and read through auth + adapters (the minimum live demo); account switcher against live auth; US-12 polish | auth merged (PR #23) |
| **one per supplier** | 4 | Swap the wrapper's local type for `import type`, and wire the real function in the shell: registry (app names), normalize + analytics (posting, engagement) | that supplier merged |

**Fallback, if suppliers merge late:** the demo mode, plus whichever suppliers are wired in. Nothing from another team's unmerged branch enters this branch.

**Cut on 2026-11-28 (moved to Later):**
- the combined "All accounts" view (US-13.4)
- dated privacy observations (US-6.5)

**Scaled down:**
- the design track: a short `DESIGN.md`, tokens and one critique pass
- e2e testing: one walkthrough covering every Must story
- the large generated sample: only if time allows
- the usability round with people: only if the course allows it (Q9)

## 13. Success criteria

- **Tests:** every Must scenario in §3 has its tagged tests passing. Root and `web` checks are green, with counts reported as measured. The structural tests (§10.2) pass.
- **End to end:** the e2e run on the production build passes. All five pages can be reached by keyboard, and the demo banner is on every screen.
- **Live:** a real account signs in at `127.0.0.1`, reads, shows the Overview and signs out with the data cleared. Manual steps and screenshots are in the PR.
- **Usability:** at least 4 of 5 tasks completed without help by each of three first-time users, reported as observed. If the course does not allow sessions (Q9), the agent proxy is reported instead, labelled as a proxy.
- **Performance:** baseline measured for presenting and first-rendering the Overview from the partial sample (its main collections are at the 1,000-record cap), or from a larger generated sample if time allows; median of 5 runs. Proposed target: under 300 ms on a team laptop, to be confirmed once the baseline exists. Analysis runs in a Worker and never blocks input.
- **Live with partial suppliers:** works with whichever suppliers are on `main`, the minimum being auth + adapters; each supplier's missing facts read "not available yet", never 0.
- **Coupling:** no supplier type outside `src/ui/sources/`; no `temporary/` folder; adding a page touches only its own files and one navigation entry.
- **Review:** the reviewer can run the demo from each PR description in two commands.

## 14. Open questions

1. **Composition root and `web/`:** does the team agree that the UI owns the composition root, in a top-level `web/` package? (Blocks slice 1.)
2. **Dependencies:** approve react, react-dom, vite, @vitejs/plugin-react, vitest, @testing-library/react, happy-dom and @playwright/test (the last is already a root devDependency).
3. ~~**Retire the generic widget format?**~~ **Decided (2026-11-28):** yes. It follows from this spec's architecture (React pages with typed view models per page). Its honesty rules are kept in `ui-present`. T6 defines the first view models, and they serve as the template for the other pages.
4. **Privacy module (G-4):** who computes dated observations? Without an owner, US-6 ships counts only.
5. **Hosting:** is a local `127.0.0.1` demo acceptable for the final presentation (G-3)?
6. ~~**Split with ex188**~~ **Decided (2026-11-28):** Yinuo owns all parts of the `ui` module for now. The layer boundaries stay as specified, so the work can be split again later at the same handshake (`ReadModel` plus the samples).
7. **Design references:** are `pdsls/`, the `SocialLens/` prototype and Test_Module's styles the "existing work" to build on, or are there others?
8. **CI for `web/`:** add a workflow so its checks gate PRs? This edits CI, so it needs the team.
9. **Usability sessions:** are three classmates fine, and does an informal session need course approval?
