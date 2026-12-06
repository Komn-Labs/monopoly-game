import { useState } from "react";
import { BOARD, JAIL_FINE, type GameActionType, type GameState } from "@game/shared";
import { Board } from "../board/Board.js";
import { BuyDialog } from "../dialogs/BuyDialog.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { TileDetails } from "../dialogs/TileDetails.js";
import { Dice } from "../game/Dice.js";
import { CARD_MS, type LocalGamePlaying } from "../game/useLocalGame.js";
import { PlayerPanel } from "../panels/PlayerPanel.js";
import { useServerConnected } from "../socket.js";

/** Button text for each action. Step 2.8 turns these into the full action bar. */
function actionLabel(type: GameActionType, state: GameState): string {
  switch (type) {
    case "roll":
      return "Roll dice";
    case "buy": {
      const stage = state.turn.stage;
      const tile = stage.type === "awaitingBuyDecision" ? BOARD[stage.tileIndex] : undefined;
      return tile && "price" in tile ? `Buy for $${tile.price}` : "Buy";
    }
    case "decline":
      return "Don't buy";
    case "payJailFine":
      return `Pay $${JAIL_FINE} fine`;
    case "useJailCard":
      return "Use jail card";
    case "endTurn":
      return "End turn";
  }
}

export function GameScreen({ game }: { game: LocalGamePlaying }) {
  const connected = useServerConnected();
  const { state, view, dice, rolling, busy, available, log, error, seed, card, dismissCard, act, leaveGame } = game;
  const current = view.players[view.currentPlayerIndex];
  // The Buy dialog takes over the buy and decline buttons once the piece has arrived.
  const buyDialogOpen = !busy && state.turn.stage.type === "awaitingBuyDecision";
  const [detailsTile, setDetailsTile] = useState<number | null>(null);

  return (
    <main className="app game">
      <Board
        players={view.players}
        currentPlayerId={current?.id}
        properties={view.properties}
        onTileClick={setDetailsTile}
      >
        <h1 className="board__title">Board Game</h1>

        {current && (
          <p className="turn">
            <span className="turn__dot" style={{ background: current.color }} />
            <span>
              <strong>{current.name}</strong>’s turn
            </span>
          </p>
        )}

        <Dice dice={dice} rolling={rolling} />

        <div className="actions">
          {busy ? (
            <button className="roll-button" disabled style={{ background: current?.color }}>
              {rolling ? "Rolling…" : "…"}
            </button>
          ) : buyDialogOpen ? null : (
            available.map((type) => (
              <button
                key={type}
                className="roll-button"
                onClick={() => void act(type)}
                style={{ background: current?.color }}
              >
                {actionLabel(type, state)}
              </button>
            ))
          )}
        </div>

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {buyDialogOpen && <BuyDialog state={state} available={available} onAct={(type) => void act(type)} />}

        {card && (
          <CardPopup
            card={card}
            view={view}
            autoMs={CARD_MS}
            onDismiss={dismissCard}
            escapeCloses={detailsTile === null}
          />
        )}

        {detailsTile !== null && (
          <TileDetails tileIndex={detailsTile} view={view} onClose={() => setDetailsTile(null)} />
        )}

        <ol className="log" aria-live="polite">
          {log.map((entry) => (
            <li key={entry.id}>
              <span className="log__dot" style={{ background: entry.color }} />
              {entry.text}
            </li>
          ))}
        </ol>

        <p className="footer">
          <span className={`status ${connected ? "status--ok" : "status--bad"}`}>
            ● Server {connected ? "connected" : "disconnected"}
          </span>
          <span className="seed" title="Add ?seed=… to the address to replay this game">
            Seed {seed}
          </span>
          <button
            className="link-button"
            onClick={() => {
              if (window.confirm("Start a new game? The current game will be lost.")) leaveGame();
            }}
          >
            New game
          </button>
        </p>
      </Board>
      <PlayerPanel view={view} onTileClick={setDetailsTile} />
    </main>
  );
}
