import { useCallback, useState } from "react";
import type { GameActionType } from "@game/shared";
import { Board } from "../board/Board.js";
import { BuyDialog } from "../dialogs/BuyDialog.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { TileDetails } from "../dialogs/TileDetails.js";
import { Dice } from "../game/Dice.js";
import { ActionBar } from "../game/ActionBar.js";
import { CARD_MS, type LocalGamePlaying } from "../game/useLocalGame.js";
import { PlayerPanel } from "../panels/PlayerPanel.js";
import { useServerConnected } from "../socket.js";

export function GameScreen({ game }: { game: LocalGamePlaying }) {
  const connected = useServerConnected();
  const { state, view, dice, rolling, busy, available, log, error, seed, card, dismissCard, act, leaveGame } = game;
  const current = view.players[view.currentPlayerIndex];
  // The Buy dialog takes over the buy and decline buttons once the piece has arrived.
  const buyDialogOpen = !busy && state.turn.stage.type === "awaitingBuyDecision";
  const onAct = useCallback((type: GameActionType) => void act(type), [act]);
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

        <ActionBar
          state={state}
          available={available}
          busy={busy}
          rolling={rolling}
          readingCard={card !== null}
          dialogOpen={buyDialogOpen || card !== null || detailsTile !== null}
          color={current?.color}
          onAct={onAct}
        />

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {buyDialogOpen && <BuyDialog state={state} available={available} onAct={onAct} />}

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
