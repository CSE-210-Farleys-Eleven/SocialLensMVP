# SocialLensMVP

SocialLens (CSE 210, Group 11): a browser-first dashboard that reads a person's public AT Protocol (Bluesky) data and shows activity, engagement and privacy-relevant observations.

## How it works

Data flows one way through independent modules in `src/`:

```
auth ──► pipeline ( registry ──► adapters ──► normalize ──► analytics ) ──► ui ──► web/
```

| Module | Role |
|---|---|
| `auth` | Sign-in and sessions |
| `registry` | The signed-in account's apps and collections, and which are supported |
| `adapters` | Read the network: AT Protocol repo and identity, Bluesky engagement counts, offline fixtures |
| `normalize` | App-specific records to one shared model |
| `analytics` | Activity and engagement calculations |
| `pipeline` | Runs registry → adapters → normalize → analytics for one signed-in account and returns what each produced |
| `ui` | What every page says, and the app's state (framework-free) |
| `web/` | The app itself: React pages and the entry that connects auth, the pipeline and the ui (not a module) |

Modules talk only through the contracts in [`transition/`](transition/README.md), and none calls another: each receives what it needs as arguments. The `pipeline` module runs the chain, and `web/src/shell/` is the one place that hands the real modules to it. All modules above are implemented.

Not implemented: privacy observations (no module supplies them, so that section says "Not available").

## Run

```
npm install
npm run check      # type check, module-boundary check, tests (no network)
npm run smoke      # optional: live read-only read of the public @bsky.app account
```

The app:

```
npm --prefix web install
npm --prefix web run dev   # http://127.0.0.1:5173 (sign-in needs this exact address, not localhost)
npm run test:app           # whole-app browser tests on fake accounts (builds web/ first)
```

Sign-in works locally with no setup. Tests never use a real account: `tests/` holds a fake network and fake sign-in server, and every fake identity is `did:plc:fixture…` / `*.fixture.test`.

## Contributing

See [`contracts/`](contracts/README.md) for pull request and commit rules, and [`AGENTS.md`](AGENTS.md) if you are running a coding agent here.
