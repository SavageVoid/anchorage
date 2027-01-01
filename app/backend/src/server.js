import os from 'node:os';
import { readFileSync } from 'node:fs';
import { createApp } from './app.js';
import { createDatabase } from './db.js';
import { createMetrics } from './metrics.js';
import { log } from './log.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: process.env.DATABASE_URL,
  version: process.env.APP_VERSION || pkg.version,
  // In Kubernetes the hostname is the pod name.
  podName: process.env.POD_NAME || os.hostname(),
  shutdownTimeoutMs: Number(process.env.SHUTDOWN_TIMEOUT_MS ?? 10000),
};

if (!config.databaseUrl) {
  log('error', 'DATABASE_URL is not set');
  process.exit(1);
}

const db = createDatabase({ connectionString: config.databaseUrl, log });
const metrics = createMetrics({ version: config.version });
const app = createApp({ db, metrics, version: config.version, podName: config.podName, log });

const startup = new AbortController();
db.connectWithRetry(startup.signal);

const server = app.listen(config.port, '0.0.0.0', () =>
  log('info', 'api listening', { port: config.port, version: config.version, pod: config.podName }),
);
// Longer than nginx's upstream keep-alive, so the proxy never reuses a socket
// that Node has just closed.
server.keepAliveTimeout = 65000;

// Graceful shutdown. Kubernetes sends SIGTERM after the preStop hook, by which
// time the pod has left the Service endpoints. Requests already in flight are
// finished, then the database pool is closed. A rolling update drops nothing.
let stopping = false;
function shutdown(signal) {
  if (stopping) return;
  stopping = true;
  log('info', 'shutting down', { signal });
  startup.abort();

  const force = setTimeout(() => {
    log('warn', 'shutdown timed out, exiting');
    process.exit(1);
  }, config.shutdownTimeoutMs);
  force.unref();

  server.close(async () => {
    await db.close().catch(() => {});
    log('info', 'shutdown complete');
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
