import type { ReactNode } from "react";
import { GAME_NAME } from "../name.js";

/** The page around a message (a problem, the server can't be reached, a new version): a card on the plain page. */
export function LobbyPage({ children }: { children: ReactNode }) {
  return (
    <div className="lobby-page">
      <div className="lobby online">
        <h1 className="lobby__title">{GAME_NAME}</h1>
        {children}
      </div>
    </div>
  );
}
