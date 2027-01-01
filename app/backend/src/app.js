import express from 'express';
import { randomBytes } from 'node:crypto';

const MAX_TEXT = 200;
const MAX_ORDER_ITEMS = 50;

const toBook = (row) => ({
  id: row.id,
  title: row.title,
  author: row.author,
  price: Number(row.price),
  createdAt: row.created_at,
});

const toOrder = (row) => ({
  orderId: row.reference,
  items: row.book_ids.length,
  total: Number(row.total),
  createdAt: row.created_at,
});

export function validateBook(body) {
  const title = typeof body?.title === 'string' ? body.title.trim() : '';
  const author = typeof body?.author === 'string' ? body.author.trim() : '';
  const price = body?.price === undefined || body?.price === '' ? 0 : Number(body.price);
  if (!title || !author) return { error: 'title and author are required' };
  if (title.length > MAX_TEXT || author.length > MAX_TEXT) return { error: `title and author must be at most ${MAX_TEXT} characters` };
  if (!Number.isFinite(price) || price < 0 || price > 100000) return { error: 'price must be a number between 0 and 100000' };
  return { value: { title, author, price: Math.round(price * 100) / 100 } };
}

export function validateOrder(body) {
  const ids = body?.bookIds;
  if (!Array.isArray(ids) || ids.length === 0) return { error: 'bookIds must be a non-empty array' };
  if (ids.length > MAX_ORDER_ITEMS) return { error: `an order can hold at most ${MAX_ORDER_ITEMS} items` };
  if (!ids.every((id) => Number.isInteger(id) && id > 0)) return { error: 'bookIds must be positive integers' };
  return { value: ids };
}

// Escape % and _ so a search for "100%" is literal, not a wildcard.
const likePattern = (q) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

export function createApp({ db, metrics, version, podName, startedAt = Date.now(), log = () => {} }) {
  const app = express();
  app.disable('x-powered-by');

  app.use(metrics.middleware);
  // Tells the caller which replica answered; the web UI uses it to show load balancing.
  app.use((_req, res, next) => {
    res.set('X-Served-By', podName);
    next();
  });
  app.use(express.json({ limit: '16kb' }));

  // Liveness: is this process able to serve HTTP at all? Deliberately does NOT
  // touch the database: a database outage must not make Kubernetes restart
  // healthy API pods, it should surface as 5xx responses that the alert can see.
  app.get('/health', (_req, res) => res.json({ status: 'ok' }));

  app.get('/metrics', async (_req, res, next) => {
    try {
      res.set('Content-Type', metrics.contentType);
      res.end(await metrics.render());
    } catch (err) {
      next(err);
    }
  });

  const api = express.Router();
  api.use((req, _res, next) => {
    req.routePrefix = req.baseUrl; // keeps the "/api" part of the metrics route label
    next();
  });
  const requireDb = (_req, res, next) =>
    db.isReady() ? next() : res.status(503).json({ error: 'database is not ready yet' });

  api.get('/status', async (_req, res) => {
    let database;
    try {
      database = { status: 'up', latencyMs: Math.round((await db.ping()) * 10) / 10 };
    } catch (err) {
      database = { status: 'down', error: err.message };
    }
    res.json({
      service: 'anchorage-api',
      version,
      pod: podName,
      uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
      database,
    });
  });

  api.get('/books', requireDb, async (req, res, next) => {
    try {
      const q = String(req.query.q ?? '').trim().slice(0, 100);
      const { rows } = q
        ? await db.query(
            'SELECT * FROM books WHERE title ILIKE $1 OR author ILIKE $1 ORDER BY id',
            [likePattern(q)],
          )
        : await db.query('SELECT * FROM books ORDER BY id');
      res.json(rows.map(toBook));
    } catch (err) {
      next(err);
    }
  });

  api.post('/books', requireDb, async (req, res, next) => {
    const { error, value } = validateBook(req.body);
    if (error) return res.status(400).json({ error });
    try {
      const { rows } = await db.query(
        'INSERT INTO books (title, author, price) VALUES ($1, $2, $3) RETURNING *',
        [value.title, value.author, value.price],
      );
      res.status(201).json(toBook(rows[0]));
    } catch (err) {
      next(err);
    }
  });

  api.get('/orders', requireDb, async (_req, res, next) => {
    try {
      const { rows } = await db.query('SELECT * FROM orders ORDER BY id DESC LIMIT 10');
      res.json(rows.map(toOrder));
    } catch (err) {
      next(err);
    }
  });

  api.post('/orders', requireDb, async (req, res, next) => {
    const { error, value: bookIds } = validateOrder(req.body);
    if (error) return res.status(400).json({ error });
    try {
      const unique = [...new Set(bookIds)];
      const { rows } = await db.query('SELECT id, price FROM books WHERE id = ANY($1::int[])', [unique]);
      if (rows.length !== unique.length) return res.status(400).json({ error: 'unknown book id in order' });

      // Sum in cents to avoid floating point drift (0.1 + 0.2).
      const cents = new Map(rows.map((r) => [r.id, Math.round(Number(r.price) * 100)]));
      const total = bookIds.reduce((sum, id) => sum + cents.get(id), 0) / 100;
      const reference = `ORD-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString('hex').toUpperCase()}`;

      const inserted = await db.query(
        'INSERT INTO orders (reference, book_ids, total) VALUES ($1, $2, $3) RETURNING *',
        [reference, bookIds, total],
      );
      res.status(201).json({ message: 'Order placed', ...toOrder(inserted.rows[0]) });
    } catch (err) {
      next(err);
    }
  });

  app.use('/api', api);

  app.use((_req, res) => res.status(404).json({ error: 'not found' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'request body is not valid JSON' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'request body is too large' });
    log('error', 'request failed', { method: req.method, path: req.path, error: err.message });
    res.status(500).json({ error: 'internal server error' });
  });

  return app;
}
