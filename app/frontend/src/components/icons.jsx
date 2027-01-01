import React from 'react';

const base = {
  width: 18,
  height: 18,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

export const AnchorIcon = () => (
  <svg {...base} width={30} height={30} className="brand-mark">
    <circle cx="12" cy="5" r="2.5" />
    <path d="M12 7.5V21M7 11h10M4 14c0 4 3.6 7 8 7s8-3 8-7" />
  </svg>
);

export const SearchIcon = () => (
  <svg {...base}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </svg>
);

export const CartIcon = () => (
  <svg {...base}>
    <circle cx="9" cy="20" r="1.4" />
    <circle cx="18" cy="20" r="1.4" />
    <path d="M2.5 3h2.6l2.4 12h11.2l2-8.5H6.2" />
  </svg>
);

export const PulseIcon = () => (
  <svg {...base}>
    <path d="M3 12h4l2.5-6 4 12 2.5-6H21" />
  </svg>
);

export const ReceiptIcon = () => (
  <svg {...base}>
    <path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6" />
  </svg>
);
