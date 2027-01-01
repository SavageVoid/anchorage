import pg from 'pg';
import { setTimeout as sleep } from 'node:timers/promises';

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS books (
    id         SERIAL PRIMARY KEY,
    title      TEXT NOT NULL,
    author     TEXT NOT NULL,
    price      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE TABLE IF NOT EXISTS orders (
    id         SERIAL PRIMARY KEY,
    reference  TEXT NOT NULL UNIQUE,
    book_ids   INTEGER[] NOT NULL,
    total      NUMERIC(10,2) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
`;

const SEED = `
  INSERT INTO books (title, author, price) VALUES
    ('Site Reliability Engineering', 'Betsy Beyer et al.', 39.50),
    ('Kubernetes Up & Running', 'Brendan Burns et al.', 44.00),
    ('Designing Data-Intensive Applications', 'Martin Kleppmann', 45.00),
    ('Observability Engineering', 'Charity Majors et al.', 49.00),
    ('The Phoenix Project', 'Gene Kim et al.', 24.99),
    ('The Pragmatic Programmer', 'David Thomas & Andrew Hunt', 39.99);
`;

// Any constant works; it only has to be the same in every replica.
const MIGRATION_LOCK = 727274;

export function createDatabase({ connectionString, log }) {
  const pool = new pg.Pool({
    connectionString,
    max: 10,
    connectionTimeoutMillis: 3000,
    idleTimeoutMillis: 30000,
  });

  // Without this listener a dropped idle connection (for example PostgreSQL
  // restarting) is an unhandled 'error' event and kills the whole process.
  // With it the API stays up and answers 5xx, which the metrics record.
  pool.on('error', (err) => log('warn', 'postgres pool error', { error: err.message }));

  let ready = false;

  // Schema and seed run in one transaction behind an advisory lock, so several
  // replicas starting at the same moment cannot seed the table twice.
  async function migrate() {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
      await client.query(SCHEMA);
      const { rows } = await client.query('SELECT COUNT(*)::int AS n FROM books');
      if (rows[0].n === 0) await client.query(SEED);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  // The HTTP server starts straight away and this runs in the background with
  // exponential backoff (1s, 2s, 4s ... 15s). The pod never crash-loops just
  // because the database came up later than the API.
  async function connectWithRetry(signal) {
    let delay = 1000;
    for (let attempt = 1; !signal?.aborted; attempt++) {
      try {
        await migrate();
        ready = true;
        log('info', 'database ready', { attempt });
        return;
      } catch (err) {
        log('warn', 'database not reachable yet', { attempt, retryInMs: delay, error: err.message });
        await sleep(delay, undefined, { signal }).catch(() => {});
        delay = Math.min(delay * 2, 15000);
      }
    }
  }

  async function ping() {
    const started = process.hrtime.bigint();
    await pool.query('SELECT 1');
    return Number(process.hrtime.bigint() - started) / 1e6;
  }

  return {
    query: (text, params) => pool.query(text, params),
    isReady: () => ready,
    connectWithRetry,
    ping,
    close: () => pool.end(),
  };
}
