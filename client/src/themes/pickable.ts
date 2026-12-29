import { OFFERED_THEMES, THEMES } from "@game/shared";

/**
 * The themes the pickers show. While we work on the game (`npm run dev`) that is all of them, so an unfinished one
 * can be looked at and played; the built game, and so every player, is offered only the finished ones.
 */
export const themesToPick = (mode: string): typeof OFFERED_THEMES => (mode === "development" ? [...THEMES] : OFFERED_THEMES);

export const PICKABLE_THEMES = themesToPick(import.meta.env.MODE);
