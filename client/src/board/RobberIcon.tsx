/** A masked robber in a striped shirt with a bag of money, drawn for the Go to Jail corner. */
export function RobberIcon() {
  return (
    <svg className="tile__icon tile__icon--drawn" viewBox="0 0 40 40" width="1em" height="1em" aria-hidden>
      {/* Striped shirt */}
      <path d="M7 40 V31 Q7 26 13 25 H27 Q33 26 33 31 V40 Z" fill="#fff" stroke="#1f2330" strokeWidth="1.2" />
      {[28, 32, 36].map((y) => (
        <rect key={y} x="7.6" y={y} width="24.8" height="2" fill="#1f2330" />
      ))}
      {/* Head, cap and eye mask */}
      <circle cx="20" cy="16" r="8" fill="#f2c9a0" stroke="#1f2330" strokeWidth="1.2" />
      <path d="M11.8 14 A8.2 8.2 0 0 1 28.2 14 Z" fill="#1f2330" />
      <rect x="11.5" y="14.6" width="17" height="4.6" rx="2.3" fill="#1f2330" />
      <circle cx="16.4" cy="16.9" r="1.2" fill="#fff" />
      <circle cx="23.6" cy="16.9" r="1.2" fill="#fff" />
      {/* Bag of money */}
      <path d="M30 27 Q25 31 26 35.5 Q27 39 32 39 Q37 39 38 35.5 Q39 31 34 27 Z" fill="#c9a26b" stroke="#1f2330" strokeWidth="1" />
      <rect x="30" y="25.6" width="4" height="2" rx="0.8" fill="#8a6a3d" stroke="#1f2330" strokeWidth="0.6" />
      <text x="32" y="36.6" textAnchor="middle" fontSize="7" fontWeight="800" fill="#1f2330">$</text>
    </svg>
  );
}
