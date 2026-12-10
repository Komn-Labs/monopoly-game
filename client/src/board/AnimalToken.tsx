import type { ReactNode } from "react";
import { PLAYER_COLORS } from "@game/shared";

/**
 * Player tokens: a round badge in the player's colour with a drawn animal face.
 * The animal follows the colour (each colour in PLAYER_COLORS has its own), so
 * nothing about it is stored in the game: players can be told apart by shape
 * as well as by colour. All the art is our own.
 */
export const ANIMALS = ["fox", "penguin", "frog", "owl", "octopus", "rabbit", "turtle", "panda"] as const;
export type Animal = (typeof ANIMALS)[number];

/** The animal for a player colour (one of PLAYER_COLORS; any other colour gets one by its letters). */
export function animalFor(color: string): Animal {
  const index = PLAYER_COLORS.findIndex((c) => c.value === color);
  if (index >= 0) return ANIMALS[index % ANIMALS.length]!;
  let sum = 0;
  for (const ch of color) sum += ch.charCodeAt(0);
  return ANIMALS[sum % ANIMALS.length]!;
}

const INK = "#1f2330";
const CREAM = "#fff8ec";

/** The face of each animal, drawn on a 40 x 40 area in cream with dark features. */
const FACES: Record<Animal, ReactNode> = {
  fox: (
    <>
      <path d="M7 7 L16 14 H24 L33 7 L32 23 Q20 36 8 23 Z" fill={CREAM} stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
      <path d="M9.5 11 L14 15 L10 19 Z M30.5 11 L26 15 L30 19 Z" fill={INK} />
      <circle cx="15" cy="21" r="1.9" fill={INK} />
      <circle cx="25" cy="21" r="1.9" fill={INK} />
      <path d="M17.5 27.5 H22.5 L20 31 Z" fill={INK} />
    </>
  ),
  penguin: (
    <>
      <ellipse cx="20" cy="21" rx="12" ry="14" fill={INK} />
      <ellipse cx="20" cy="24" rx="8.2" ry="10" fill={CREAM} />
      <circle cx="15.6" cy="17" r="3" fill={CREAM} />
      <circle cx="24.4" cy="17" r="3" fill={CREAM} />
      <circle cx="15.9" cy="17.3" r="1.5" fill={INK} />
      <circle cx="24.1" cy="17.3" r="1.5" fill={INK} />
      <path d="M17 20.5 H23 L20 25 Z" fill="#f59e0b" stroke={INK} strokeWidth="0.8" strokeLinejoin="round" />
    </>
  ),
  frog: (
    <>
      <ellipse cx="20" cy="24" rx="14" ry="10.5" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="12.5" cy="14" r="5.5" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="27.5" cy="14" r="5.5" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="12.5" cy="14.3" r="2.4" fill={INK} />
      <circle cx="27.5" cy="14.3" r="2.4" fill={INK} />
      <path d="M11 26 Q20 33 29 26" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="17" cy="22" r="0.9" fill={INK} />
      <circle cx="23" cy="22" r="0.9" fill={INK} />
    </>
  ),
  owl: (
    <>
      <path d="M8 8 L15 12 H25 L32 8 L33 24 Q33 34 20 34 Q7 34 7 24 Z" fill={CREAM} stroke={INK} strokeWidth="1.3" strokeLinejoin="round" />
      <circle cx="14.5" cy="20" r="6" fill="#fff" stroke={INK} strokeWidth="1.3" />
      <circle cx="25.5" cy="20" r="6" fill="#fff" stroke={INK} strokeWidth="1.3" />
      <circle cx="15" cy="20" r="2.8" fill={INK} />
      <circle cx="25" cy="20" r="2.8" fill={INK} />
      <path d="M17.6 24.5 H22.4 L20 29.5 Z" fill="#f59e0b" stroke={INK} strokeWidth="0.9" strokeLinejoin="round" />
    </>
  ),
  octopus: (
    <>
      <path
        d="M7 20 Q7 6 20 6 Q33 6 33 20 Q33 24 31 27 Q32 33 28.5 34 Q26 34 26 30.5 Q25 34 22 34 Q20 34 20 31 Q20 34 18 34 Q15 34 14 30.5 Q14 34 11.5 34 Q8 33 9 27 Q7 24 7 20 Z"
        fill={CREAM}
        stroke={INK}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <circle cx="15" cy="19" r="2.2" fill={INK} />
      <circle cx="25" cy="19" r="2.2" fill={INK} />
      <path d="M17 24.5 Q20 27 23 24.5" fill="none" stroke={INK} strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="12" cy="13" r="1.3" fill="#fff" />
    </>
  ),
  rabbit: (
    <>
      <ellipse cx="14" cy="11" rx="4" ry="9.5" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <ellipse cx="26" cy="11" rx="4" ry="9.5" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <ellipse cx="14" cy="11.5" rx="1.7" ry="6.2" fill="#f9a8c9" />
      <ellipse cx="26" cy="11.5" rx="1.7" ry="6.2" fill="#f9a8c9" />
      <ellipse cx="20" cy="26" rx="11.5" ry="9.5" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="15.5" cy="24.5" r="1.8" fill={INK} />
      <circle cx="24.5" cy="24.5" r="1.8" fill={INK} />
      <path d="M18.4 28 H21.6 L20 29.8 Z" fill="#ec4899" />
      <path d="M20 29.8 V31.5 M17.5 32 Q20 33.5 22.5 32" fill="none" stroke={INK} strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
  turtle: (
    <>
      <circle cx="20" cy="7.5" r="4.6" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="18.4" cy="6.8" r="0.9" fill={INK} />
      <circle cx="21.6" cy="6.8" r="0.9" fill={INK} />
      <circle cx="8.5" cy="17" r="3.6" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="31.5" cy="17" r="3.6" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="11" cy="32" r="3.6" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <circle cx="29" cy="32" r="3.6" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <ellipse cx="20" cy="22.5" rx="11.5" ry="12" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <path d="M20 16.5 L25 19.6 V25.4 L20 28.5 L15 25.4 V19.6 Z" fill="none" stroke={INK} strokeWidth="1.2" strokeLinejoin="round" />
      <path d="M20 16.5 V12 M25 19.6 L29 17.5 M25 25.4 L29 27.5 M20 28.5 V33 M15 25.4 L11 27.5 M15 19.6 L11 17.5" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
    </>
  ),
  panda: (
    <>
      <circle cx="11" cy="10" r="4.6" fill={INK} />
      <circle cx="29" cy="10" r="4.6" fill={INK} />
      <circle cx="20" cy="21" r="13" fill={CREAM} stroke={INK} strokeWidth="1.3" />
      <ellipse cx="14.2" cy="20" rx="3.6" ry="4.6" fill={INK} transform="rotate(20 14.2 20)" />
      <ellipse cx="25.8" cy="20" rx="3.6" ry="4.6" fill={INK} transform="rotate(-20 25.8 20)" />
      <circle cx="14.6" cy="19.6" r="1.1" fill="#fff" />
      <circle cx="25.4" cy="19.6" r="1.1" fill="#fff" />
      <ellipse cx="20" cy="26" rx="2.6" ry="1.9" fill={INK} />
      <path d="M20 27.5 V29.5 M17.6 30.2 Q20 32 22.4 30.2" fill="none" stroke={INK} strokeWidth="1.1" strokeLinecap="round" />
    </>
  ),
};

interface PlayerTokenProps {
  /** The player's colour (a PLAYER_COLORS value). */
  color: string;
  /** Names the token for screen readers and the hover text; leave out when the name is written next to it. */
  name?: string;
  className?: string;
}

/** A round token in the player's colour with their animal on it. Sized by its CSS class (1em by default). */
export function PlayerToken({ color, name, className = "ptoken" }: PlayerTokenProps) {
  const animal = animalFor(color);
  return (
    <svg
      className={className}
      viewBox="0 0 40 40"
      width="1em"
      height="1em"
      role={name ? "img" : undefined}
      aria-label={name ? `${name}, the ${animal}` : undefined}
      aria-hidden={name ? undefined : true}
    >
      {name && <title>{name}</title>}
      <circle cx="20" cy="20" r="19" fill={color} stroke="#fff" strokeWidth="2" />
      {/* A soft shine and shade so the badge looks like a raised coin. */}
      <path d="M5.5 15 A15.5 15.5 0 0 1 34.5 15 Q20 9 5.5 15 Z" fill="#fff" opacity="0.16" />
      <circle cx="20" cy="20" r="19" fill="none" stroke="rgb(0 0 0 / 0.28)" strokeWidth="1" />
      <g transform="translate(2.6 2.8) scale(0.87)">{FACES[animal]}</g>
    </svg>
  );
}
