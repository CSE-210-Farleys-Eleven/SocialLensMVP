# registry: input / output contract

Owner: Daniel. Source of truth for types: [`src/registry/contract.ts`](../../src/registry/contract.ts).
Schema version: **1**. Read-only: this module never writes to any network.

## One function

```ts
import { loadAccounts } from 'src/registry';
import type { AccountsRegistryOutput } from 'src/registry/contract';
const out: AccountsRegistryOutput = await loadAccounts(auth, { adapterOptions?, fetch?, now?, signal? });
```

`loadAccounts` **never rejects**. Failures become entries in `out.issues`.

It answers two questions for the signed-in user:

* **accounts:** which account to analyse (the signed-in one).
* **registry:** which apps appear in each account's repo, and which of their collections we support.

It then builds one ready-to-use `AdapterRequest` per account, so the caller can pass it straight to `collect()`.

## Flow

The accounts step runs first. The registry runs inside it, once per account.

1. **Accounts:** check that `auth.info.pdsUrl` is a public https origin, then list the signed-in repo's collections (`describeRepo`).
2. **Registry:** `buildRegistry(collections)` groups the collections by app and marks which are supported. Pure code, no network.
3. **Request:** `collectionsToRequest(apps)` keeps only supported apps' collections, and the module builds the `AdapterRequest`.
 
```
loadAccounts(auth) → safe PDS URL? → describeRepo → valid list? → buildRegistry → collectionsToRequest → request
```
 
The accounts step decides **which account** is analysed (the signed-in one).
The registry decides **which collections** its request includes (those of supported apps).

## Input: `AuthInput` + `LoadOptions`

| Field | Type | From | Notes |
|---|---|---|---|
| `auth.info.did` | `did:plc:…` / `did:web:host` | **auth** | The signed-in account. |
| `auth.info.handle` | string | **auth** | Display only. Auth falls back to the DID when it has no verified handle; see how `subject` is built. |
| `auth.info.pdsUrl` | https origin | **auth** | Must be a public https origin, or no request is sent (`unsafe-url`). |
| `auth.info.status`, `authServer`, `scopes`, `signedInAt` | | **auth** | Passed through; not used for logic. |
| `auth.fetch` | `typeof fetch` | **auth** | Optional. The OAuth client's authenticated fetch. Only forwarded into `request.session`, never used here. |
| `opts.adapterOptions` | `AdapterRequest['options']` | UI / app shell | Optional. Copied unchanged into the request. |
| `opts.fetch` | `typeof fetch` | tests | Optional. Used for this module's own public reads. Default: the global `fetch`, wrapped so browsers don't throw "Illegal invocation". |
| `opts.now` | `() => Date` | tests | Optional. Clock for `generatedAt` and timings. Default: `() => new Date()`. |
| `opts.signal` | `AbortSignal` | UI | Optional. Cancels the request; a cancelled request becomes an `aborted` issue. |
 
No tokens are needed: everything this module reads is public.

### With auth
 
`auth.getSession(did)` returns exactly an `AuthInput`. Auth can hold several signed-in accounts, so the app shell
calls `loadAccounts` once per account:
 
```ts
const outputs = await Promise.all(
  auth.getState().accounts.map((a) => loadAccounts(auth.getSession(a.did)!)),
);
```
 
When auth's `subscribe` reports that an account left, drop its output; nothing is stored here.

## Output: `AccountsRegistryOutput`

```jsonc
{
  "schemaVersion": 1,
  "generatedAt": "2026-01-01T00:00:00.000Z",
  "accounts": [
    {
      "did": "did:plc:…",
      "handle": "alice.test",
      "pdsUrl": "https://…",               // as given by auth
      "verification": "self",
      "apps": [
        { "id": "app.bsky", "name": "Bluesky", "supported": true,
          "collections": ["app.bsky.feed.like", "app.bsky.feed.post"] },
        { "id": "pub.leaflet", "name": "Leaflet", "supported": false,
          "collections": ["pub.leaflet.document"] }
      ],
      "request": {                          // pass to collect()
        "subject": { "did": "did:plc:…", "handle": "alice.test", "pdsUrl": "https://…" },
        "collections": ["app.bsky.feed.like", "app.bsky.feed.post"],
        "session": { "did": "did:plc:…", "fetch": "<function>" },
        "options": { "maxRecordsPerCollection": 1000 }   // only if adapterOptions given
      }
    }
  ],
  "issues": [ { "source": "registry", "code": "http-error", "severity": "warning", "message": "…", "retryable": true } ],
  "complete": true,
  "timingsMs": { "total": 40 }
}
```

### `accounts[]`

| Field | Notes |
|---|---|
| `verification` | Always `self` (the signed-in account). |
| `pdsUrl` | As given by auth, not normalised. The checked origin is in `request.subject.pdsUrl`. |
| `apps` | Every app found in the repo. Empty if the repo couldn't be listed. |
| `request` | An `AdapterRequest` (see [`transition/adapters/`](../adapters/README.md)). Never null. |

### How each `request` is built

* `subject.did`: from auth.
* `subject.handle`: from auth, **left out if it is a DID** (auth's fallback), so the adapters don't raise a false `handle-mismatch`.
* `subject.pdsUrl`: the **checked https origin** (no path or trailing slash). Left out if the URL is unsafe; the adapter then finds the data server from the DID document, which wins anyway.
* `collections`: every collection of a **supported** app in the repo. Unsupported apps are listed in `apps` but not requested.
  **Omitted** if the repo couldn't be listed (unsafe URL, error, or an invalid response), so the adapter discovers collections itself.
  An empty repo gives `collections: []`.
* `session`: `{ did, fetch? }` for the signed-in account (see Open questions).
* `options`: copied from `opts.adapterOptions`, if given.

### What callers can rely on

* `accounts` has exactly one entry, the signed-in account, even when every request failed.
* `complete` is true iff the repo was listed with a valid response and there is no `error` issue. Otherwise treat `apps` as partial.
* `describeRepo` must return `collections` as an array of strings. Anything else (a number, an object, `null`, missing, entries that aren't strings, or a body that isn't an object) is a `bad-response` issue, with `collections` omitted and `complete: false`.
* Requests: 1 (`describeRepo`), 8 s timeout covering the whole response. No link records are read.
* Issue messages are user-safe: no tokens, no full URLs.
* Everything is plain JSON **except** `request.session.fetch`. Keep the output on the main thread; send only adapter results to a Worker.

### Registry

`KNOWN_APPS` in [`registry.ts`](../../src/accounts-registry/registry.ts) lists the apps we recognise. Only `supported: true` apps are requested.

| `id` (NSID prefix) | Name | Supported |
|---|---|---|
| `app.bsky` | Bluesky | yes |
| `site.standard` | Standard.site | no |
| `chat.bsky` | Bluesky (chat settings) | no |
| `pub.leaflet` | Leaflet | no |
| `sh.tangled` | Tangled | no |
| `blue.linkat` | Linkat | no |
| `app.sociallens` | Social Lens (link records) | no |

An app is identified by the first two segments of the collection name (`app.bsky.feed.post` → `app.bsky`).
Order in `apps`: supported, then known-but-unsupported, then unknown; alphabetical by name within each.
Unknown prefixes are shown with their domain as the name (`com.example` → `example.com`) and `supported: false`.
Prefixes must be confirmed against real repos (e.g. with pdsls.dev) before being marked supported.


Pure helpers (no network): `buildRegistry(collections)`, `collectionsToRequest(apps)`, `appIdOf(nsid)`, `lookupApp(appId)`.

### Issue codes

Issues use the adapters' shape and codes. `source` is `"accounts"`. All are currently `severity: "warning"`.

| Code | When |
|---|---|
| `unsafe-url` | `auth.info.pdsUrl` is not a public https origin. Nothing is sent. |
| `bad-response` | The data server's answer is unreadable or not a list of strings. |
| `network`, `timeout`, `aborted` | Couldn't reach the server, it took over 8 s, or the caller cancelled. Retryable. |
| `rate-limited` | HTTP 429. Retryable. |
| `not-found`, `bad-request`, `http-error` | HTTP 404, 400, or another error status (5xx retryable). |
| `adapter-crashed` | Anything unexpected. |


## Using the request with the adapters
 
The registry only builds the request; `collect()` decides which adapters run.
 
* `atproto` reads the listed `collections` (or runs `describeRepo` itself if they are omitted) and re-checks the PDS URL.
* `bluesky` adds engagement counts when `app.bsky.feed.post` is in `collections`. It never receives the session.
* `fixtures` is chosen by the caller, not the request: `collect(request, { pipeline: createFixturePipeline('typical') })`.
  To run the registry on the same fake network, pass the adapters' fixture fetch: `loadAccounts(auth, { fetch })`.

## Tests
 
```
npm test
```
 
`src/registry/registry.test.ts`, 32 tests over fake networks with fixture identities only:
 
* `loadAccounts`: typical (one account, one request, app order, supported-only collections, subject, session, options, clock, complete),
  data server down, unsafe PDS URL, cancelled, handle is the DID, default `fetch` (no `opts.fetch`, browser-style `this` check),
  and 9 `describeRepo` bodies (8 invalid shapes reported as `bad-response`, an empty list accepted).
* `registry.ts` on its own: `appIdOf`, `lookupApp`, `buildRegistry`, `collectionsToRequest`.

## Open questions

* **Plain JSON across boundaries.** `request.session.fetch` is a function. Proposed (also in `transition/auth/`):
  output `session: { did }` only, and the app shell attaches `auth.getSession(did).fetch` right before `collect()`.
  Needs agreement from the adapters owner.
* **Linked accounts.** Postponed. Analysing DIDs other than the signed-in one stretches the self-only rule, and mutual
  link records would need a write. Auth's model (each account added by signing into it) may replace them.
* **Which collections to request.** Every collection of a supported app is requested. For @bsky.app that is 14
  collections and 895 records, while analytics uses only `app.bsky.feed.post` (150). A per-app list of needed
  collections would cut that.
* **App identification.** The first-two-segments rule can merge two apps under one parent domain and can't match a
  longer prefix. Longest-prefix matching against `KNOWN_APPS` would fix it.

## Out of scope for this module

Writes, linked accounts, OAuth, reading records, engagement, schema normalization, analytics,
network-wide indexes (Constellation/ClearSky).