import type { ReactNode } from "react";

/** The page around a message (a problem, the server can't be reached, a new version): a card on the plain page. */
export function LobbyPage({ children }: { children: ReactNode }) {
  return (
    <div className="lobby-page">
      <div className="lobby online">
        <h1 className="lobby__title">Board Game</h1>
        {children}
      </div>
    </div>
  );
}
