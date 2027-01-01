import React, { useState } from 'react';
import { CartIcon } from './icons.jsx';
import { money } from '../format.js';

export default function Cart({ cart, booksById, onQty, onCheckout }) {
  const [busy, setBusy] = useState(false);
  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ book: booksById.get(Number(id)), qty }))
    .filter((l) => l.book);
  const total = lines.reduce((sum, l) => sum + Math.round(l.book.price * 100) * l.qty, 0) / 100;

  const checkout = async () => {
    setBusy(true);
    await onCheckout();
    setBusy(false);
  };

  return (
    <section className="card">
      <h2 className="panel-title">
        <CartIcon /> Cart
      </h2>
      {lines.length === 0 ? (
        <p className="muted small">Your cart is empty. Add a title from the catalogue.</p>
      ) : (
        <>
          <ul className="lines">
            {lines.map(({ book, qty }) => (
              <li key={book.id}>
                <span className="line-title">{book.title}</span>
                <span className="qty">
                  <button aria-label={`Remove one ${book.title}`} onClick={() => onQty(book.id, -1)}>
                    −
                  </button>
                  {qty}
                  <button aria-label={`Add one ${book.title}`} onClick={() => onQty(book.id, 1)}>
                    +
                  </button>
                </span>
                <span className="line-price">{money(book.price * qty)}</span>
              </li>
            ))}
          </ul>
          <div className="total">
            <span>Total</span>
            <strong>{money(total)}</strong>
          </div>
          <button className="btn btn-block" onClick={checkout} disabled={busy}>
            {busy ? 'Placing order…' : 'Place order'}
          </button>
        </>
      )}
    </section>
  );
}
