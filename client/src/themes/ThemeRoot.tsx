import { createContext, useContext, useLayoutEffect, type ReactNode } from "react";
import type { ColorGroup, ThemeId } from "@game/shared";
import { CITY } from "./city/look.js";
import { KINGDOM } from "./kingdom/look.js";
import { LAST_ENCORE } from "./lastEncore/look.js";
import { rememberLook } from "../loading/lastLook.js";
import type { Look } from "./look.js";

/** Each theme's look. */
export const LOOKS: Readonly<Record<ThemeId, Look>> = { city: CITY, lastEncore: LAST_ENCORE, kingdom: KINGDOM };

const LookContext = createContext<Look>(CITY);

/** The pictures of the theme in use (Model city outside any ThemeRoot). */
export const useLook = (): Look => useContext(LookContext);

/** The sets' colours in the theme in use. */
export const useSetColors = (): Readonly<Record<ColorGroup, string>> => useLook().sets;

/**
 * Shows everything inside it in a theme. The theme's colours come from its
 * style sheet, through `data-theme` on the page (so the background changes
 * too), and its pictures from `useLook()`. `remember`: the next loading page
 * waits in this theme (loading/lastLook.ts). Not for the lobby: its look is
 * the same for everyone and says nothing about the game they play, so it has
 * colours of its own too (`data-lobby`).
 */
export function ThemeRoot({ theme, remember = true, children }: { theme: ThemeId; remember?: boolean; children: ReactNode }) {
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = theme;
    // So the next loading page, before it knows the theme, waits in this one.
    if (remember) rememberLook(theme);
    else document.documentElement.dataset.lobby = "";
    return () => {
      delete document.documentElement.dataset.theme;
      delete document.documentElement.dataset.lobby;
    };
  }, [theme, remember]);
  return <LookOf theme={theme}>{children}</LookOf>;
}

/** Draws what is inside it with a theme's pictures, and leaves the page's colours alone (the theme picker's samples). */
export function LookOf({ theme, children }: { theme: ThemeId; children: ReactNode }) {
  return <LookContext.Provider value={LOOKS[theme]}>{children}</LookContext.Provider>;
}
