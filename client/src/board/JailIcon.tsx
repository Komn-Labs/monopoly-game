/** A barred cell window, drawn for the Jail corner. Sized by the font, like the emoji icons. */
export function JailIcon() {
  return (
    <svg className="tile__icon tile__icon--svg" viewBox="0 0 32 32" width="1em" height="1em" aria-hidden>
      <rect x="3" y="3" width="26" height="26" rx="3" fill="#ffe7c2" stroke="#4a3426" strokeWidth="2.5" />
      <rect x="3" y="3" width="26" height="6" rx="2" fill="#4a3426" />
      {[9, 14, 19, 24].map((x) => (
        <rect key={x} x={x - 1.25} y="8" width="2.5" height="21" rx="1" fill="#5b6275" />
      ))}
      <rect x="4" y="18" width="24" height="2.5" fill="#5b6275" />
    </svg>
  );
}
