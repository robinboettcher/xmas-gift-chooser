# Contributing

Thank you for helping. This is a small hobby project, so the rules are short.

## Getting started

```sh
npm ci
npm run dev
```

Node.js 22 or newer is required. `npm ci` also activates the Git hook that checks commit messages.

Before you push, run what the CI runs:

```sh
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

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
