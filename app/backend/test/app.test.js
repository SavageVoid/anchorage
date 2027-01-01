import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp, validateBook, validateOrder } from '../src/app.js';
import { createMetrics } from '../src/metrics.js';

// In-memory stand-in for the database, so the HTTP layer can be tested without
// PostgreSQL. `down` simulates an outage after start-up.
const state = { ready: true, down: false };
const books = [
  { id: 1, title: 'Site Reliability Engineering', author: 'Betsy Beyer et al.', price: '39.50', created_at: new Date() },
  { id: 2, title: 'The Phoenix Project', author: 'Gene Kim et al.', price: '24.99', created_at: new Date() },
];
const fakeDb = {
  isReady: () => state.ready,
  ping: async () => {
    if (state.down) throw new Error('connect ECONNREFUSED');
    return 1.2;
  },
  query: async (sql, params = []) => {
    if (state.down) throw new Error('connect ECONNREFUSED');
    if (sql.startsWith('SELECT * FROM books WHERE')) {
      const needle = params[0].slice(1, -1).toLowerCase();
      return { rows: books.filter((b) => b.title.toLowerCase().includes(needle)) };
    }
    if (sql.startsWith('SELECT * FROM books')) return { rows: books };
    if (sql.startsWith('SELECT id, price FROM books')) return { rows: books.filter((b) => params[0].includes(b.id)) };
    if (sql.startsWith('INSERT INTO books')) {
      return { rows: [{ id: 3, title: params[0], author: params[1], price: String(params[2]), created_at: new Date() }] };
    }
    if (sql.startsWith('INSERT INTO orders')) {
      return { rows: [{ reference: params[0], book_ids: params[1], total: String(params[2]), created_at: new Date() }] };
    }
    throw new Error(`unexpected query: ${sql}`);
  },
};

let base;
let server;
before(async () => {
  const app = createApp({ db: fakeDb, metrics: createMetrics({ version: 'test' }), version: 'test', podName: 'pod-a' });
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

const call = (path, init) => fetch(base + path, init);
const post = (path, body) =>
  call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

test('health answers without the database and names the pod', async () => {
  state.down = true;
  const res = await call('/health');
  state.down = false;
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('x-served-by'), 'pod-a');
});

test('lists and searches books', async () => {
  const all = await (await call('/api/books')).json();
  assert.equal(all.length, 2);
  assert.equal(all[0].price, 39.5);
  const found = await (await call('/api/books?q=phoenix')).json();
  assert.deepEqual(found.map((b) => b.id), [2]);
});

test('returns 503 while the schema is not ready', async () => {
  state.ready = false;
  const res = await call('/api/books');
  state.ready = true;
  assert.equal(res.status, 503);
});

test('a database outage becomes HTTP 500 and is counted in the metrics', async () => {
  state.down = true;
  const res = await call('/api/books');
  const status = await (await call('/api/status')).json();
  state.down = false;
  assert.equal(res.status, 500);
  assert.equal(status.database.status, 'down');

  const text = await (await call('/metrics')).text();
  assert.match(text, /http_requests_total\{method="GET",route="\/api\/books",status_code="500"\} 1/);
  assert.match(text, /http_request_duration_seconds_bucket\{le="0.005",method="GET",route="\/api\/books"\}/);
  assert.match(text, /app_info\{version="test"\} 1/);
});

test('unknown paths share one "unmatched" route label', async () => {
  await call('/wp-login.php');
  await call('/random/path/123');
  const text = await (await call('/metrics')).text();
  assert.match(text, /route="unmatched",status_code="404"\} 2/);
  assert.doesNotMatch(text, /wp-login/);
});

test('validates new books', async () => {
  assert.equal((await post('/api/books', { title: 'x' })).status, 400);
  assert.equal((await post('/api/books', { title: 'x', author: 'y', price: -1 })).status, 400);
  const created = await post('/api/books', { title: '  Accelerate ', author: 'Nicole Forsgren', price: '19.999' });
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal(body.title, 'Accelerate');
  assert.equal(body.price, 20);
});

test('places an order and totals it in cents', async () => {
  const res = await post('/api/orders', { bookIds: [1, 2, 2] });
  assert.equal(res.status, 201);
  const body = await res.json();
  assert.equal(body.total, 89.48);
  assert.equal(body.items, 3);
  assert.match(body.orderId, /^ORD-/);
  assert.equal((await post('/api/orders', { bookIds: [99] })).status, 400);
  assert.equal((await post('/api/orders', { bookIds: [] })).status, 400);
});

test('rejects malformed JSON with 400, not 500', async () => {
  const res = await call('/api/books', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{bad' });
  assert.equal(res.status, 400);
});

test('validators', () => {
  assert.ok(validateBook({ title: 'a', author: 'b' }).value);
  assert.ok(validateBook({ title: 'a'.repeat(201), author: 'b' }).error);
  assert.ok(validateOrder({ bookIds: [1.5] }).error);
  assert.ok(validateOrder({ bookIds: Array(51).fill(1) }).error);
});
