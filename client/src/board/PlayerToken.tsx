import type { CSSProperties } from "react";
import { PLAYER_COLORS } from "@game/shared";
import { usePicturesHere } from "../loading/heldPictures.js";
import { isHeavy, type Look } from "../themes/look.js";
import { useLook } from "../themes/ThemeRoot.js";

/**
 * The players' pieces. The piece follows the colour (each colour in
 * PLAYER_COLORS has its own), so nothing about it is stored in the game: players
 * can be told apart by shape as well as by colour. The theme draws each one.
 */
export const TOKENS = [
  { name: "dog" },
  { name: "cat" },
  { name: "car" },
  { name: "ship" },
  { name: "plane" },
  { name: "rocket" },
  { name: "vaultor" },
  { name: "vesper" },
] as const;
export type TokenName = (typeof TOKENS)[number]["name"];

/** The pieces with names of their own. */
const NAMES: Partial<Record<TokenName, string>> = { vaultor: "Vaultor", vesper: "Vesper" };

/** How a piece is called in words: "the dog", but Vaultor or Vesper, who have names of their own. */
export function pieceName(token: TokenName): string {
  return NAMES[token] ?? `the ${token}`;
}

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

/** A player's character in a gold ring, over their colour: the players' rows. Their coin until the character's picture is here. */
export function PlayerPortrait({ look, color }: { look: Look; color: string }) {
  const coin = look.coin(tokenNameFor(color));
  const here = usePicturesHere(coin.jumping);
  return (
    <span className="portrait" style={{ "--player-color": color } as CSSProperties} aria-hidden>
      <img src={here ? coin.jumping : coin.whole} alt="" draggable={false} />
    </span>
  );
}

interface PlayerTokenProps {
  /** The player's colour (a PLAYER_COLORS value). */
  color: string;
  /** Names the token for screen readers and the hover text; leave out when the name is written next to it. */
  name?: string;
  className?: string;
  /** It is this player's turn, or the colour just picked: the character jumps out of it, once its pictures are here. */
  up?: boolean;
}

/**
 * The theme's round coin for a player's piece. Sized by its CSS class (1em by default).
 */
export function PlayerToken({ color, name, className = "ptoken", up = false }: PlayerTokenProps) {
  const token = tokenFor(color);
  const look = useLook();
  const coin = look.coin(token.name);
  const out = usePicturesHere(...(up ? [coin.empty, coin.jumping] : [])) && up;
  return (
    <span
      className={`${className} coin ${out ? "coin--up" : ""}`}
      style={{ "--coin": `url("${out ? coin.empty : coin.whole}")`, "--player-color": color } as CSSProperties}
      role={name ? "img" : undefined}
      aria-label={name ? `${name}, ${pieceName(token.name)}` : undefined}
      title={name}
      aria-hidden={name ? undefined : true}
    >
      {out && <img className={`coin__character ${isHeavy(look.motions(token.name)) ? "coin__character--heavy" : ""}`} src={coin.jumping} alt="" draggable={false} />}
    </span>
  );
}
