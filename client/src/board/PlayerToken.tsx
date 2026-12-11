import { PLAYER_COLORS } from "@game/shared";
import carUrl from "../assets/icons/automobile.svg";
import catUrl from "../assets/icons/cat-face.svg";
import crownUrl from "../assets/icons/crown.svg";
import dogUrl from "../assets/icons/dog-face.svg";
import foxUrl from "../assets/icons/fox.svg";
import planeUrl from "../assets/icons/airplane.svg";
import rocketUrl from "../assets/icons/rocket.svg";
import shipUrl from "../assets/icons/ship.svg";

/**
 * Player tokens: a round badge with a coloured rim (the player's colour) around
 * a standard 3D icon (Fluent Emoji by Microsoft, MIT licence: see
 * assets/icons/LICENSE.md). The icon follows the colour (each colour in
 * PLAYER_COLORS has its own), so nothing about it is stored in the game: players
 * can be told apart by shape as well as by colour.
 */
export const TOKENS = [
  { name: "dog", url: dogUrl },
  { name: "cat", url: catUrl },
  { name: "car", url: carUrl },
  { name: "ship", url: shipUrl },
  { name: "plane", url: planeUrl },
  { name: "rocket", url: rocketUrl },
  { name: "crown", url: crownUrl },
  { name: "fox", url: foxUrl },
] as const;
export type TokenName = (typeof TOKENS)[number]["name"];

function tokenFor(color: string): (typeof TOKENS)[number] {
  const index = PLAYER_COLORS.findIndex((c) => c.value === color);
  if (index >= 0) return TOKENS[index % TOKENS.length]!;
  let sum = 0;
  for (const ch of color) sum += ch.charCodeAt(0);
  return TOKENS[sum % TOKENS.length]!;
}

/** The token's name for a player colour (one of PLAYER_COLORS; any other colour gets one by its letters). */
export function tokenNameFor(color: string): TokenName {
  return tokenFor(color).name;
}

interface PlayerTokenProps {
  /** The player's colour (a PLAYER_COLORS value). */
  color: string;
  /** Names the token for screen readers and the hover text; leave out when the name is written next to it. */
  name?: string;
  className?: string;
}

/** A round token in the player's colour with their icon on it. Sized by its CSS class (1em by default). */
export function PlayerToken({ color, name, className = "ptoken" }: PlayerTokenProps) {
  const token = tokenFor(color);
  return (
    <svg
      className={className}
      viewBox="0 0 40 40"
      width="1em"
      height="1em"
      role={name ? "img" : undefined}
      aria-label={name ? `${name}, the ${token.name}` : undefined}
      aria-hidden={name ? undefined : true}
    >
      {name && <title>{name}</title>}
      <circle cx="20" cy="20" r="19" fill={color} stroke="#fff" strokeWidth="2" />
      <circle cx="20" cy="20" r="14.6" fill="#fff8ec" />
      <circle cx="20" cy="20" r="14.6" fill="none" stroke="rgb(0 0 0 / 0.25)" strokeWidth="1" />
      <image href={token.url} x="8.4" y="8.4" width="23.2" height="23.2" />
    </svg>
  );
}
