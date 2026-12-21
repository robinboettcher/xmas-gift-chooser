# Three stages: the first one builds the app, the second one collects what
# the app needs to run, the third one only carries what runs. The base image
# is pinned by tag and digest; Dependabot keeps it fresh.
#
# The first two stages run on the platform of the machine that builds
# ($BUILDPLATFORM), also when the image is meant for another one. Node under
# emulation is slow and has crashed in the CI; this way it is never needed.

FROM --platform=$BUILDPLATFORM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS build
WORKDIR /app

# dependencies first, so this layer is reused as long as the lockfile is the same
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts

COPY . .
RUN npm run build


FROM --platform=$BUILDPLATFORM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS deps
# set by the builder: amd64 or arm64
ARG TARGETARCH
WORKDIR /app

# Only what runs, and the native parts (sharp) for the platform of the image,
# not for the machine that builds. npm calls amd64 "x64".
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
      --os=linux --libc=musl --cpu="$([ "$TARGETARCH" = "amd64" ] && echo x64 || echo "$TARGETARCH")"


FROM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400

# Security updates for the base system. The app only needs node itself, so
# the package managers are removed from the image.
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx \
      /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg /opt/yarn-* \
    && mkdir -p /app/data \
    && chown node:node /app/data

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/app/data \
    STATIC_DIR=/app/dist

WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/build ./build
COPY --from=build /app/dist ./dist

# never root
USER node
EXPOSE 8080
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 8080) + '/healthz').then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "build/server/index.js"]
