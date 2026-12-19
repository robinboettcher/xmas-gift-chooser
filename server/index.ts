/** Entry point: reads the environment and starts the server. */
import { resolve } from 'node:path';
import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 8080);
const dataDir = resolve(process.env.DATA_DIR ?? 'data');
const staticDir = resolve(process.env.STATIC_DIR ?? 'dist');

const app = await createApp({
  dataDir,
  staticDir,
  publicHost: process.env.PUBLIC_HOST,
  accessPin: process.env.ACCESS_PIN,
});

app.server.listen(port, () => {
  const pin = process.env.ACCESS_PIN?.trim() ? 'PIN required' : 'no PIN set';
  console.log(`xmas-gift-chooser is listening on port ${port} (${pin})`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void app.close().then(() => process.exit(0));
  });
}
