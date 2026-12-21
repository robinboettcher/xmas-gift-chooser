# Four stages: the first one builds the app, the second one collects what the
# app needs to run, the third one strips the base system down to what runs,
# and the last one puts the three together. The base image is pinned by tag
# and digest; Dependabot keeps it fresh.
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
#
# npm also brings parts this image never loads, about two thirds of the
# folder: sharp for glibc systems and as WebAssembly with its helpers (Alpine
# uses the musl build, which stays), and the TypeScript compiler, which
# valibot names as an optional companion for its types. They are removed,
# and so are the empty folders npm leaves behind. The two tests at the end
# stop the build if sharp ever names its packages differently.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
      --os=linux --libc=musl --cpu="$([ "$TARGETARCH" = "amd64" ] && echo x64 || echo "$TARGETARCH")" \
    && rm -rf node_modules/@img/sharp-linux-* node_modules/@img/sharp-libvips-linux-* \
      node_modules/@img/sharp-wasm32 node_modules/@emnapi node_modules/tslib \
      node_modules/typescript node_modules/.bin \
    && find node_modules -type d -empty -delete \
    && test -n "$(ls -d node_modules/@img/sharp-linuxmusl-* 2>/dev/null)" \
    && test -n "$(ls -d node_modules/@img/sharp-libvips-linuxmusl-* 2>/dev/null)"


FROM node:22.24.0-alpine3.25@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS runtime

# Security updates for the base system. Then everything goes that the app
# never touches: the package managers (npm, yarn, corepack and apk itself),
# the headers for building native add-ons, and the manual and changelog of
# node. What is left is node, its licence and a minimal Alpine.
RUN apk upgrade --no-cache \
    && apk del --no-cache apk-tools \
    && rm -rf /usr/local/lib/node_modules /usr/local/include /usr/local/share \
      /usr/local/CHANGELOG.md /usr/local/README.md \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
      /usr/local/bin/yarn /usr/local/bin/yarnpkg /usr/local/bin/docker-entrypoint.sh \
      /opt/yarn-* /var/cache/apk /root/.npm /tmp/* \
    && mkdir -p /app/data \
    && chown node:node /app/data


# Files deleted in a stage above would still be downloaded with the layers
# of the base image. Starting from nothing and copying the stripped system
# in as one layer leaves them out for good.
FROM scratch
COPY --from=runtime / /

ENV PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin \
    NODE_ENV=production \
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
