import React from 'react';
import { SearchIcon } from './icons.jsx';
import { money } from '../format.js';

// Stable, pleasant cover colour from the title, so every book gets its own spine.
function coverHue(title) {
  let h = 0;
  for (const ch of title) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export default function Catalogue({ books, state, query, onQuery, cart, onAdd, onRetry }) {
  return (
    <section className="card">
      <div className="card-head">
        <div>
          <h1>Catalogue</h1>
          <p className="muted">{state.loading ? 'Loading…' : `${books.length} title${books.length === 1 ? '' : 's'}`}</p>
        </div>
        <label className="search">
          <SearchIcon />
          <input
            type="search"
            placeholder="Search title or author"
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            aria-label="Search the catalogue"
          />
        </label>
      </div>

      {state.error ? (
        <div className="empty">
          <p>
            <strong>The catalogue is unavailable.</strong> {state.error}
          </p>
          <button className="btn" onClick={onRetry}>
            Try again
          </button>
        </div>
      ) : state.loading && books.length === 0 ? (
        <div className="grid">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="book skeleton" />
          ))}
        </div>
      ) : books.length === 0 ? (
        <div className="empty">
          <p>No books match “{query}”.</p>
        </div>
      ) : (
        <div className="grid">
          {books.map((b) => (
            <article key={b.id} className="book">
              <div className="cover" style={{ '--hue': coverHue(b.title) }}>
                <h3 title={b.title}>{b.title}</h3>
              </div>
              <div className="book-body">
                <p className="muted">{b.author}</p>
                <div className="book-foot">
                  <strong>{money(b.price)}</strong>
                  <button className="btn btn-small" onClick={() => onAdd(b.id)}>
                    {cart[b.id] ? `In cart · ${cart[b.id]}` : 'Add to cart'}
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
