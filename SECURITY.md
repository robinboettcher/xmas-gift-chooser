# Security

## Intended use

xmas-gift-chooser is a party app for a home network you trust. It is not built to be reachable from the internet:

- no HTTPS, so everything travels unencrypted inside your network
- no user accounts; every connected device may control the game
- the optional PIN keeps curious guests out, nothing more

**Never forward the port on your router, never run it on a public server and never put it behind a public tunnel.**

## What the app protects against

Even at home there are other devices, guests in the Wi-Fi and web pages that are open in a browser on the same network. The app therefore does the following.

Access

- Optional PIN (`ACCESS_PIN`). When it is set, the API, the photos and the WebSocket are locked until a device has entered it. The PIN is compared in constant time, attempts are limited to five per minute and address, and it never appears in a log. The session cookie is `HttpOnly` and `SameSite=Strict`.
- Every writing request and every WebSocket handshake must come from the app's own origin. This stops other web pages from sending commands (cross-site request forgery, cross-site WebSocket hijacking).
- The `Host` header must be an IP address, `localhost` or the value of `PUBLIC_HOST`. This stops DNS rebinding.
- No CORS headers are sent.

Input

- Every request body and every WebSocket message is checked against a schema. Unknown fields and message types are rejected, and the server relays nothing that does not match.
- Limits: 64 KB per JSON body (512 KB for a list of quiz questions), 32 KB per WebSocket message, 20 WebSocket connections, rate limits for writes, uploads and messages.
- IDs and file names are created by the server. Names sent by a client are never used as paths; path parameters must match a strict pattern.

Photos

- Only JPEG, PNG and WebP are accepted, recognised by their content.
- At most 5 MB per file and 20 photos per person.
- Every image is decoded and stored as a new JPEG of at most 1200 × 1200 pixels, with a limit on the number of input pixels. All metadata (EXIF, GPS position) is dropped. The uploaded file itself is never stored.
- Photos are served as `image/jpeg` with `X-Content-Type-Options: nosniff`.

Quiz questions

- A file with your own questions is read in the browser and never sent as a file. The server receives the finished list and checks it like every other request body.
- At most 500 questions, 120 characters per question and 40 per answer, without control characters.

Browser

- Names and quiz questions are written to the page as text only. The code base uses no `innerHTML` and no `eval`; a lint rule enforces this.
- A strict Content Security Policy without inline scripts and inline styles: `default-src 'self'; img-src 'self' blob: data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`.
- Further headers: `X-Content-Type-Options`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `X-Frame-Options: DENY` and a `Permissions-Policy` without camera, microphone and location.

Container

- Runs as a non-root user with a read-only file system, without Linux capabilities and with `no-new-privileges`. Only the data folder is writable.
- The base image is pinned by version and digest. The image contains no package manager, no development dependencies and no source code.

Supply chain

- Dependencies are installed with `npm ci` from the committed lockfile.
- Dependabot keeps dependencies, the base image and the GitHub Actions up to date: once a week, and right away for known vulnerabilities. Actions are pinned to commit hashes.
- The CI runs `npm audit`, a Trivy scan of the image, CodeQL and a secret scan with gitleaks.
- The image on `ghcr.io` is built by the CI from `main` and from version tags, only after these checks have passed. The job that publishes it is the only one with permission to write packages.

## Privacy

- Names, photos and your own quiz questions stay in the folder `data` on your machine. The app contacts no other server.
- The server logs neither names nor file contents nor the PIN.
- The repository contains sample data only. Never commit real names, photos, addresses or PINs, not even in tests, screenshots or commit messages. The folders `data/` and `prototype/` and the file `.env` are ignored by Git.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Use **Report a vulnerability** under the _Security_ tab of the repository on GitHub (private vulnerability reporting). Describe what you found and how to reproduce it. You will get an answer as soon as possible; this is a hobby project without guaranteed response times.

Only the latest version on the default branch is supported.
