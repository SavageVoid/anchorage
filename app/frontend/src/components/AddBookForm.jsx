import React, { useState } from 'react';

const EMPTY = { title: '', author: '', price: '' };

export default function AddBookForm({ onSubmit }) {
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ ...form, price: form.price === '' ? 0 : Number(form.price) });
      setForm(EMPTY);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="card add-book">
      <summary>
        <span>Add a book</span>
        <span className="muted">Written to PostgreSQL, kept on a persistent volume</span>
      </summary>
      <form onSubmit={submit} className="form">
        <label>
          Title
          <input required maxLength={200} value={form.title} onChange={set('title')} />
        </label>
        <label>
          Author
          <input required maxLength={200} value={form.author} onChange={set('author')} />
        </label>
        <label>
          Price (USD)
          <input type="number" min="0" step="0.01" inputMode="decimal" value={form.price} onChange={set('price')} />
        </label>
        <div className="form-actions">
          {error && <span className="form-error">{error}</span>}
          <button className="btn" disabled={busy}>
            {busy ? 'Saving…' : 'Add to catalogue'}
          </button>
        </div>
      </form>
    </details>
  );
}
