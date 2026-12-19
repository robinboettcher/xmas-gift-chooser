import { resolve } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const serverTarget = `http://localhost:${process.env.PORT ?? '8080'}`;

/** Serves remote.html under /remote in dev, like the production server does. */
function remoteRoute(): Plugin {
  return {
    name: 'remote-route',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === '/remote' || req.url?.startsWith('/remote?')) {
          req.url = '/remote.html' + req.url.slice('/remote'.length);
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [remoteRoute()],
  build: {
    target: 'es2022',
    rollupOptions: {
      input: {
        display: resolve(import.meta.dirname, 'index.html'),
        remote: resolve(import.meta.dirname, 'remote.html'),
      },
    },
  },
  server: {
    host: true,
    proxy: {
      '/api': serverTarget,
      '/photos': serverTarget,
      '/healthz': serverTarget,
      '/ws': { target: serverTarget, ws: true },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
    environment: 'node',
  },
});
