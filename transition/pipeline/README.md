# pipeline: input / output contract

Owner: Yinuo. Source of truth for types: [`src/pipeline/contract.ts`](../../src/pipeline/contract.ts).
Schema version: **1**. Read-only: this module makes no network request of its own and stores nothing.

## What the pipeline does

It runs the other modules in order for **one signed-in account** and returns what each one produced:

```
session (auth) ─► registry ─► adapters ─► normalize ─► analytics ─► PipelineOutcome
```

It is wiring only. It does not reshape any module's data and does not decide what a page should say
(failed, partial, zero). Those decisions belong to whoever consumes the outcome.

## One function

```ts
import { createPipeline } from 'src/pipeline';
import type { PipelineOutcome } from 'src/pipeline/contract';

const pipeline = createPipeline({ loadAccounts, collect, normalize, analyze, endpoints, fetch?, now?, adapterOptions? });
const outcome: PipelineOutcome = await pipeline.read(session, { signal?, onStep? });
```

`read` **never rejects**. A stage that throws becomes an entry in `read.issues`.

## Input

### `PipelineDeps`: the other modules, injected

The pipeline imports no other module at runtime. The app's entry point passes the real functions in;
tests pass fakes.

| Field | Type | From | Notes |
|---|---|---|---|
| `loadAccounts` | `(auth, opts?) => Promise<AccountsRegistryOutput>` | **registry** | Called with the session and `{ fetch, now, signal, adapterOptions }`. |
| `collect` | `(request, { context }) => Promise<AdapterResult>` | **adapters** | Called with the registry's ready-made request and `context: { fetch, now, signal, endpoints }`. |
| `normalize` | `(result) => NormalizeResult` | **normalize** | |
| `analyze` | `(input, signal?) => AnalyticsResult \| null` (sync or async) | **analytics** | Either `analyze`, or `analyzeInWorker` bound to a Worker factory. `null` = did not run or failed. |
| `endpoints` | `{ plcDirectory, appView }` | app entry | Passed to the adapters and echoed in the output. |
| `fetch` | `typeof fetch` | app entry | Optional. For public reads; each module's default applies when omitted. |
| `now` | `() => Date` | app entry | Optional clock. |
| `adapterOptions` | `AdapterRequest['options']` | app entry | Optional, e.g. a lower record cap. The registry copies it into the request. |

Options that were not injected are left out of the calls, so each module keeps its own defaults.

### `read(session, opts)`

| Field | Type | From | Notes |
|---|---|---|---|
| `session` | `AuthSession` (`{ info, fetch }`) | **auth** `getSession(did)` | The account to read. Its authenticated `fetch` is handed to the registry, which attaches it to the request for the adapters. |
| `opts.signal` | `AbortSignal` | caller | Aborting cancels the read. |
| `opts.onStep` | `(step) => void` | caller | Called as each stage starts: `accounts`, `reading`, `organising`, `calculating` (`index` 1 to 4 of `total` 4). A listener that throws is ignored. |

## Output: `PipelineOutcome` (plain JSON)

```jsonc
{ "kind": "cancelled" }
// or
{
  "kind": "done",
  "read": {
    "schemaVersion": 1,
    "did": "did:plc:…",                 // the session's account
    "startedAt": "2026-01-01T00:00:00.000Z",
    "finishedAt": "2026-01-01T00:00:01.000Z",
    "registry": { /* AccountsRegistryOutput, accounts WITHOUT `request` */ },
    "adapters": { /* AdapterResult, unchanged */ },
    "analytics": { /* AnalyticsResult, unchanged */ },
    "endpoints": { "plcDirectory": "https://plc.directory", "appView": "https://public.api.bsky.app" },
    "issues": [ { "source": "pipeline", "code": "analysis-unavailable", "stage": "calculating", "severity": "warning", "message": "…", "retryable": true } ]
  }
}
```

| Field | Meaning |
|---|---|
| `registry` | The registry's output for this account. `accounts` holds at most the session's own account, and the `request` field is removed because it carries the session's `fetch`. `null` if the registry stage crashed. |
| `adapters` | The adapters' result exactly as returned. `null` if the stage did not run or crashed. |
| `analytics` | The analytics result exactly as returned. `null` if it did not run, failed or crashed. |
| `issues` | Only the pipeline's own issues (below). Each module's issues stay inside that module's output. |

**`done` does not mean "successful".** It means the read ran to its end. A read where every server was
down is still `done`, with the failures recorded inside `adapters.issues` and `adapters.coverage`.
Deciding that such a read should be shown as failed is the consumer's job.

### Issue codes

| Code | Severity | When |
|---|---|---|
| `stage-crashed` | error | A stage threw, rejected or returned something unusable, which its own contract says it never does. Later stages are skipped. The thrown message is not passed on. |
| `account-missing` | error | The registry returned no entry for the session's own account. Nothing is read. Not retryable. |
| `analysis-unavailable` | warning | analytics returned `null`. What was read is still returned. |

### Cancel

`signal` is passed to the registry, the adapters and analytics. The pipeline also checks it before the
first stage and after every stage. Once it is aborted, no further stage starts and `read` resolves
`{ kind: 'cancelled' }`; nothing that was read is returned.

## Guarantees

* **Self-only:** one read concerns the session's account. Registry entries for any other account are dropped.
* **Credentials:** the session's `fetch` goes only to the registry and, through the request, to the adapters. It never appears in the output.
* **Plain JSON out:** no `Date`, functions or class instances.
* **No storage, no network of its own.**

## If you change your module's output

The pipeline passes your output through untouched, so its code does not change. Its contract imports
your contract types, so a renamed or removed type will fail the type check here. Please mention the
pipeline in your PR.
