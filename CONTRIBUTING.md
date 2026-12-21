# Contributing

Thank you for helping. This is a small hobby project, so the rules are short.

## Getting started

```sh
npm ci
npm run dev
```

Node.js 22 or newer is required. `npm ci` also activates the Git hook that checks commit messages. `npm run dev` starts the server on port 8080 and Vite on <http://localhost:5173> (TV page) and <http://localhost:5173/remote> (remote).

| Command                | What it does                               |
| ---------------------- | ------------------------------------------ |
| `npm test`             | unit and integration tests (Vitest)        |
| `npm run lint`         | ESLint                                     |
| `npm run typecheck`    | TypeScript, client and server              |
| `npm run format`       | Prettier, rewrites the files               |
| `npm run format:check` | Prettier, only checks                      |
| `npm run build`        | client into `dist`, server into `build`    |
| `npm start`            | runs the built app like the container does |

Before you push, run what the CI runs: `lint`, `format:check`, `typecheck`, `test` and `build`.

## Where things are

```text
src/core      rules of the game: draw, state, storage (no DOM)
src/shared    schemas for config, state and messages, used by client and server
src/net       API client and WebSocket link
src/ui        TV page (display), remote, setup and shared parts
src/ui/i18n   every text of the interface, in German and English
src/styles    design tokens and styles
server        HTTP API, photo store, WebSocket relay, security
```

The TV page owns the game. The server stores people and photos and relays messages between TV and remotes; it never draws.

## Conventions

- **Languages:** the interface of the app is German and English. Every text of the interface lives in `src/ui/i18n` and needs both languages; a test compares the two files. Everything else in the repository (code, comments, commits, documentation) is English.
- **Commits** follow [Conventional Commits 1.0](https://www.conventionalcommits.org/): `<type>(<scope>): <description>`, imperative, lower case, no full stop.
  - Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`
  - Scopes: `core`, `display`, `remote`, `setup`, `server`, `fx`, `docker`, `deps`
  - Breaking changes get a `!` and a `BREAKING CHANGE:` footer.
  - Examples: `feat(core): add weighted draw without back-to-back repeats`, `docs: add quick start for docker compose`
- Keep commits small. Every commit builds and passes the tests.
- **Privacy:** never commit real names, photos, addresses or PINs. Use the sample people ("Person 1") and circles with initials in tests and screenshots.

## Releases

A release is a tag on `main` of the form `v1.2.3`. For such a tag the CI publishes the image with the fixed tags `1.2.3` and `1.2`, next to `latest`, which follows `main`. Before tagging, set the same version in `package.json`.

## Design notes

- `src/core` holds the rules of the game and stays free of DOM and network code. Changes there need tests.
- Names reach the page through `textContent` only. `innerHTML` and `eval` are forbidden by a lint rule.
- Animate `transform` and `opacity` only, give every press an immediate response, and honour `prefers-reduced-motion`.
- On the TV page nothing is smaller than 28 px at 1080p. Sizes are written in `rem`; the root font size scales with the screen.
- New security-relevant behaviour needs a test. See [SECURITY.md](SECURITY.md) for the rules the server follows.
