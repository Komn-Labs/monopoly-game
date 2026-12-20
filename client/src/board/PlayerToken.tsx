import type { CSSProperties } from "react";
import { PLAYER_COLORS } from "@game/shared";
import type { Look } from "../themes/look.js";
import { useLook } from "../themes/ThemeRoot.js";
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

/** A player's character in a gold ring, over their colour: the players' rows of a theme with pictures. */
export function PlayerPortrait({ look, color }: { look: Look; color: string }) {
  return (
    <span className="portrait" style={{ "--player-color": color } as CSSProperties} aria-hidden>
      <img src={look.coin(tokenNameFor(color)).jumping} alt="" draggable={false} />
    </span>
  );
}

interface PlayerTokenProps {
  /** The player's colour (a PLAYER_COLORS value). */
  color: string;
  /** Names the token for screen readers and the hover text; leave out when the name is written next to it. */
  name?: string;
  className?: string;
  /** It is this player's turn, or the colour just picked: in a theme with coins, the character jumps out of it. */
  up?: boolean;
}

/**
 * A round token in the player's colour with their icon on it, or the theme's
 * coin for them. Sized by its CSS class (1em by default).
 */
export function PlayerToken({ color, name, className = "ptoken", up = false }: PlayerTokenProps) {
  const token = tokenFor(color);
  const look = useLook();
  if (look) {
    const coin = look.coin(token.name);
    return (
      <span
        className={`${className} coin ${up ? "coin--up" : ""}`}
        style={{ "--coin": `url("${up ? coin.empty : coin.whole}")`, "--player-color": color } as CSSProperties}
        role={name ? "img" : undefined}
        aria-label={name ? `${name}, the ${token.name}` : undefined}
        title={name}
        aria-hidden={name ? undefined : true}
      >
        {up && <img className="coin__character" src={coin.jumping} alt="" draggable={false} />}
      </span>
    );
  }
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
