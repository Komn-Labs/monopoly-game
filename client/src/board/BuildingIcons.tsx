/** A little house with a roof, a door and a window, for the colour strip. */
export function HouseIcon() {
  return (
    <svg className="tile__house" viewBox="0 0 20 20" aria-hidden>
      <path d="M10 1.8 L18.6 9.6 H16.4 V18.4 H3.6 V9.6 H1.4 Z" fill="#fff" stroke="#1f2330" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M10 1.8 L18.6 9.6 H1.4 Z" fill="#3b4256" stroke="#1f2330" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="8.4" y="12.6" width="3.2" height="5.8" fill="#8a5a2b" />
      <rect x="4.8" y="11.2" width="2.6" height="2.6" fill="#9cc9f5" stroke="#1f2330" strokeWidth="0.6" />
    </svg>
  );
}

/** A hotel: a taller building with lit windows and an H sign. */
export function HotelIcon() {
  return (
    <svg className="tile__hotel" viewBox="0 0 24 28" aria-hidden>
      <rect x="2" y="4" width="20" height="22.5" rx="1.5" fill="#1f2330" stroke="#fff" strokeWidth="1.6" />
      <rect x="8" y="0.8" width="8" height="5" rx="1" fill="#e5383b" stroke="#fff" strokeWidth="1" />
      <text x="12" y="4.9" textAnchor="middle" fontSize="4.6" fontWeight="800" fill="#fff">H</text>
      {[8, 13, 18].flatMap((y) =>
        [5.5, 10.5, 15.5].map((x) => <rect key={`${x}-${y}`} x={x} y={y} width="3" height="3" rx="0.4" fill="#ffd54a" />),
      )}
      <rect x="10" y="22" width="4" height="4.5" fill="#9cc9f5" />
    </svg>
  );
}
