import React from 'react';
import { ReceiptIcon } from './icons.jsx';
import { money } from '../format.js';

const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function RecentOrders({ orders }) {
  return (
    <section className="card">
      <h2 className="panel-title">
        <ReceiptIcon /> Recent orders
      </h2>
      {orders.length === 0 ? (
        <p className="muted small">No orders yet.</p>
      ) : (
        <ul className="orders">
          {orders.map((o) => (
            <li key={o.orderId}>
              <code>{o.orderId}</code>
              <span className="muted">
                {o.items} item{o.items === 1 ? '' : 's'} · {time(o.createdAt)}
              </span>
              <strong>{money(o.total)}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
