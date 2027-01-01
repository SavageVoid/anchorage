// Empty by default: the browser calls /api/... on its own origin and nginx (or
// the Vite dev server) forwards it to the backend. '??' keeps an explicit empty
// value instead of falling back to another host.
const BASE = import.meta.env.VITE_API_URL ?? '';

const listeners = new Set();

// Every response is reported to subscribers together with the pod that served
// it (X-Served-By header), which powers the "Live traffic" panel.
export function onResponse(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function request(path, { method = 'GET', body } = {}) {
  const started = performance.now();
  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const entry = { at: Date.now(), method, path, status: 0, ms: Math.round(performance.now() - started), pod: null };
    listeners.forEach((fn) => fn(entry));
    throw new Error('Network error: the API could not be reached');
  }

  const entry = {
    at: Date.now(),
    method,
    path: path.split('?')[0],
    status: res.status,
    ms: Math.round(performance.now() - started),
    pod: res.headers.get('X-Served-By'),
  };
  listeners.forEach((fn) => fn(entry));

  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error ?? `Request failed with HTTP ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  books: (q = '') => request(`/api/books${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  addBook: (book) => request('/api/books', { method: 'POST', body: book }),
  orders: () => request('/api/orders'),
  placeOrder: (bookIds) => request('/api/orders', { method: 'POST', body: { bookIds } }),
  status: () => request('/api/status'),
};
