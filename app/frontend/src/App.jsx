import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { useLiveTraffic, useServiceStatus } from './hooks.js';
import Catalogue from './components/Catalogue.jsx';
import AddBookForm from './components/AddBookForm.jsx';
import Cart from './components/Cart.jsx';
import RecentOrders from './components/RecentOrders.jsx';
import PlatformPanel from './components/PlatformPanel.jsx';
import { AnchorIcon } from './components/icons.jsx';
import { money } from './format.js';



export default function App() {
  const [query, setQuery] = useState('');
  const [books, setBooks] = useState([]);
  const [booksState, setBooksState] = useState({ loading: true, error: null });
  const [cart, setCart] = useState({}); // bookId -> quantity
  const [orders, setOrders] = useState([]);
  const [toast, setToast] = useState(null);

  const status = useServiceStatus();
  const traffic = useLiveTraffic();

  const notify = useCallback((text, tone = 'ok') => {
    setToast({ text, tone, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadBooks = useCallback(async (q) => {
    setBooksState((s) => ({ ...s, loading: true }));
    try {
      setBooks(await api.books(q));
      setBooksState({ loading: false, error: null });
    } catch (err) {
      setBooksState({ loading: false, error: err.message });
    }
  }, []);

  const loadOrders = useCallback(async () => {
    try {
      setOrders(await api.orders());
    } catch {
      /* the status panel already shows when the API is degraded */
    }
  }, []);

  // Debounced search: one request after the user stops typing for 250 ms.
  useEffect(() => {
    const t = setTimeout(() => loadBooks(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query, loadBooks]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const booksById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const changeQty = (id, delta) =>
    setCart((c) => {
      const qty = (c[id] ?? 0) + delta;
      const next = { ...c };
      if (qty <= 0) delete next[id];
      else next[id] = Math.min(qty, 10);
      return next;
    });

  const placeOrder = async () => {
    const bookIds = Object.entries(cart).flatMap(([id, qty]) => Array(qty).fill(Number(id)));
    try {
      const order = await api.placeOrder(bookIds);
      setCart({});
      notify(`Order ${order.orderId} placed · ${money(order.total)}`);
      loadOrders();
    } catch (err) {
      notify(err.message, 'error');
    }
  };

  const addBook = async (book) => {
    const created = await api.addBook(book);
    notify(`Added “${created.title}” to the catalogue`);
    loadBooks(query.trim());
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <AnchorIcon />
          <div>
            <strong>Anchorage</strong>
            <span>Book catalogue · sample workload</span>
          </div>
        </div>
        <StatusPill status={status} />
      </header>

      <main className="layout">
        <section className="primary">
          <Catalogue
            books={books}
            state={booksState}
            query={query}
            onQuery={setQuery}
            cart={cart}
            onAdd={(id) => changeQty(id, 1)}
            onRetry={() => loadBooks(query.trim())}
          />
          <AddBookForm onSubmit={addBook} />
        </section>

        <aside className="sidebar">
          <Cart cart={cart} booksById={booksById} onQty={changeQty} onCheckout={placeOrder} />
          <PlatformPanel status={status} traffic={traffic} />
          <RecentOrders orders={orders} />
        </aside>
      </main>

      <footer className="footer">
        React · nginx · Node.js · PostgreSQL — on Kubernetes, watched by Prometheus and Grafana
      </footer>

      {toast && (
        <div key={toast.id} className={`toast toast-${toast.tone}`} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
}

function StatusPill({ status }) {
  if (!status.data && !status.error) return <span className="pill pill-muted">Checking…</span>;
  if (status.error) return <span className="pill pill-bad">API unreachable</span>;
  if (status.data.database.status !== 'up') return <span className="pill pill-warn">Degraded · database down</span>;
  return <span className="pill pill-good">All systems normal</span>;
}
