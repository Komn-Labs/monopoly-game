/** The admin page's icons: one line drawing each, in the colour of the text around it. */
const PATHS = {
  live: "M5 4h14v14H5zM9 8h.01M15 8h.01M12 11h.01M9 14h.01M15 14h.01",
  people: "M9 11a4 4 0 100-8 4 4 0 000 8zM2 21v-2a5 5 0 015-5h4a5 5 0 015 5v2M16 3.5a4 4 0 010 7M22 21v-2a5 5 0 00-3.5-4.7",
  clock: "M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3.5 2",
  rooms: "M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01",
  overview: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  countries: "M12 21a9 9 0 100-18 9 9 0 000 18zM3 12h18M12 3c3 3 3.5 6 3.5 9s-.5 6-3.5 9c-3-3-3.5-6-3.5-9s.5-6 3.5-9",
  games: "M7 4h10v5a5 5 0 01-10 0zM7 6H3c0 3 1.5 5 4 5M17 6h4c0 3-1.5 5-4 5M12 14v4M8 21h8",
  board: "M3 3h18v18H3zM8 3v18M16 3v18M3 8h18M3 16h18",
  fair: "M12 4v16M8 20h8M5 7h14M5 7l-3 6h6zM19 7l-3 6h6z",
  link: "M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1.5 1.5M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1.5-1.5",
  back: "M4 12a8 8 0 108-8H5M9 8L5 4l4-4",
  server: "M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01M12 7.5h4M12 16.5h4",
  flag: "M5 21V4h13l-3 4.5 3 4.5H5",
  fine: "M5 12l5 5L19 7",
  dots: "M4.5 12h1M11.5 12h1M18.5 12h1",
  menu: "M4 7h16M4 12h16M4 17h16",
  sun: "M12 16a4 4 0 100-8 4 4 0 000 8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M5 19l1.4-1.4M17.6 6.4L19 5",
  moon: "M20 14a8 8 0 11-10-10 6.5 6.5 0 0010 10z",
  out: "M9 4H4v16h5M15 8l5 4-5 4M20 12H9",
} as const;

export type IconName = keyof typeof PATHS;

export const Icon = ({ name }: { name: IconName }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d={PATHS[name]} />
  </svg>
);
