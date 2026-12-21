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
}).catch((error: unknown) => {
  const code = (error as NodeJS.ErrnoException | null)?.code;
  if (code === 'EACCES' || code === 'EPERM' || code === 'EROFS') {
    // typical on Linux: Docker created the folder for root, the app runs as user 1000
    console.error(
      `Cannot write to the data folder ${dataDir}. ` +
        'On Linux run "sudo chown -R 1000:1000 data" next to compose.yaml and start again.',
    );
    process.exit(1);
  }
  throw error;
});

app.server.listen(port, () => {
  const pin = process.env.ACCESS_PIN?.trim() ? 'PIN required' : 'no PIN set';
  console.log(`xmas-gift-chooser is listening on port ${port} (${pin})`);
});

/** How long open connections get to finish when the app is stopped. */
const SHUTDOWN_MS = 5000;

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    setTimeout(() => process.exit(1), SHUTDOWN_MS).unref();
    void app.close().then(() => process.exit(0));
  });
}
