/** The waiting room's small line icons (11.10), drawn in the colour of the words around them. */
import type { ReactNode } from "react";

export type RoomIconName =
  | "board"
  | "rules"
  | "cash"
  | "players"
  | "auctions"
  | "doubleRent"
  | "holidayPot"
  | "jail"
  | "chat"
  | "people"
  | "crown"
  | "joined"
  | "away"
  | "link"
  | "share"
  | "leave"
  | "arrow"
  | "lock"
  | "next";

const PATHS: Record<RoomIconName, ReactNode> = {
  board: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
      <path d="M3.5 8.5h17M3.5 15.5h17M8.5 3.5v17M15.5 3.5v17" />
    </>
  ),
  rules: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2.5" />
      <path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3" />
    </>
  ),
  cash: (
    <>
      <rect x="3" y="6" width="18" height="12" rx="2.5" />
      <circle cx="12" cy="12" r="2.6" />
    </>
  ),
  players: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.6a3 3 0 0 1 0 5.8M17.5 14.2a5.5 5.5 0 0 1 3 4.8" />
    </>
  ),
  auctions: <path d="M14 4l6 6M11 7l6 6M12.5 5.5l-4 4 6 6 4-4M9.5 12.5L4 18l2 2 5.5-5.5" />,
  doubleRent: <path d="M4 18V9l4-3 4 3v9zM12 18V9l4-3 4 3v9z" />,
  holidayPot: (
    <>
      <path d="M5 10h14l-1.5 8.5a2 2 0 0 1-2 1.5h-7a2 2 0 0 1-2-1.5z" />
      <path d="M8 10V8a4 4 0 0 1 8 0v2" />
    </>
  ),
  jail: (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M9 4v16M15 4v16" />
    </>
  ),
  chat: (
    <>
      <path d="M4 12a8 8 0 1 1 3.2 6.4L4 19.5l1-3.4A8 8 0 0 1 4 12z" />
      <path d="M8.5 12h.01M12 12h.01M15.5 12h.01" />
    </>
  ),
  people: (
    <>
      <circle cx="9" cy="8.5" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.6a3 3 0 0 1 0 5.8M17.5 14.2a5.5 5.5 0 0 1 3 4.8" />
    </>
  ),
  crown: <path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" stroke="none" />,
  joined: (
    <>
      <circle cx="12" cy="12" r="9" fill="currentColor" stroke="none" />
      <path d="M7.8 12.3l2.8 2.8 5.6-5.8" stroke="var(--room-icon-on, #0b2328)" strokeWidth="2.4" />
    </>
  ),
  away: (
    <>
      <path d="M12 3.5l9.5 16.5h-19z" />
      <path d="M12 10v4.5M12 17.2v.01" />
    </>
  ),
  link: (
    <>
      <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.7l1-1" />
    </>
  ),
  share: (
    <>
      <circle cx="17.5" cy="5.5" r="2.5" />
      <circle cx="6.5" cy="12" r="2.5" />
      <circle cx="17.5" cy="18.5" r="2.5" />
      <path d="M8.7 10.8l6.6-4M8.7 13.2l6.6 4" />
    </>
  ),
  leave: (
    <>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M10 16l-4-4 4-4M6 12h10" />
    </>
  ),
  arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <path d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
    </>
  ),
  next: <path d="M9 5l7 7-7 7" />,
};

export function RoomIcon({ name, className = "room-icon" }: { name: RoomIconName; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
