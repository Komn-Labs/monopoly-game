import { useLook } from "../themes/ThemeRoot.js";

/**
 * Simple, bold buildings that read at a glance even when small: a house is a
 * white box under a red roof; a hotel is a bigger blue house with a white "H".
 * Both have a dark outline, so they show on every set's colour. A theme may have
 * its own pictures of them.
 */
export function HouseIcon({ className = "tile__house" }: { className?: string }) {
  const look = useLook();
  if (look) return <img className={className} src={look.house} alt="" draggable={false} />;
  return (
    <svg className={className} viewBox="0 0 20 20" aria-hidden>
      <path d="M3.5 9.5 H16.5 V18.5 H3.5 Z" fill="#fff" stroke="#1f2330" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M10 1.5 L19 10 H1 Z" fill="#e5383b" stroke="#1f2330" strokeWidth="1.6" strokeLinejoin="round" />
      <rect x="8.2" y="12.5" width="3.6" height="6" fill="#1f2330" />
    </svg>
  );
}

export function HotelIcon({ className = "tile__hotel" }: { className?: string }) {
  const look = useLook();
  if (look) return <img className={className} src={look.hotel} alt="" draggable={false} />;
  return (
    <svg className={className} viewBox="0 0 26 24" aria-hidden>
      <path d="M3 10 H23 V22.8 H3 Z" fill="#2f5bd3" stroke="#1f2330" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M13 1.2 L25 10.5 H1 Z" fill="#e5383b" stroke="#1f2330" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M8.8 13.3 V20.2 M17.2 13.3 V20.2 M8.8 16.8 H17.2" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}
