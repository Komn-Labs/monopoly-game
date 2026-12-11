import type { ReactNode } from "react";

/**
 * The page around the lobby screens (home, waiting room, "new version"): a card
 * on the plain page. The board only appears once the game starts. `aside` (the
 * chat) goes to the left of the card.
 */
export function LobbyPage({ children, wide = false, aside }: { children: ReactNode; wide?: boolean; aside?: ReactNode }) {
  return (
    <div className="lobby-page">
      {aside}
      <div className={`lobby online ${wide ? "lobby--wide" : ""}`}>
        <h1 className="lobby__title">Board Game</h1>
        {children}
      </div>
    </div>
  );
}
