import { useCallback, useState } from "react";
import type { GameAction, TurnActionType } from "@game/shared";
import { Board } from "../board/Board.js";
import { BuyDialog } from "../dialogs/BuyDialog.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { ManageDialog } from "../dialogs/ManageDialog.js";
import { TileDetails } from "../dialogs/TileDetails.js";
import { Dice } from "../game/Dice.js";
import { ActionBar } from "../game/ActionBar.js";
import { CARD_MS, type LocalGamePlaying } from "../game/useLocalGame.js";
import { GameLog } from "../panels/GameLog.js";
import { PlayerPanel } from "../panels/PlayerPanel.js";
import { useServerConnected } from "../socket.js";

export function GameScreen({ game }: { game: LocalGamePlaying }) {
  const connected = useServerConnected();
  const { state, view, dice, rolling, busy, available, canManage, log, error, seed, card, dismissCard, act, leaveGame } =
    game;
  const current = view.players[view.currentPlayerIndex];
  // The Buy dialog takes over the buy and decline buttons once the piece has arrived.
  const buyDialogOpen = !busy && state.turn.stage.type === "awaitingBuyDecision";
  const onAct = useCallback((type: TurnActionType) => void act(type), [act]);
  const [detailsTile, setDetailsTile] = useState<number | null>(null);
  const [managing, setManaging] = useState(false);
  const onManage = useCallback(() => setManaging(true), []);
  const onManageAct = useCallback((action: GameAction) => void act(action), [act]);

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
          dialogOpen={buyDialogOpen || card !== null || detailsTile !== null || managing}
          color={current?.color}
          onAct={onAct}
          canManage={canManage}
          onManage={onManage}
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

        {managing && current && (
          <ManageDialog
            view={view}
            playerId={current.id}
            busy={busy}
            onAct={onManageAct}
            onClose={() => setManaging(false)}
          />
        )}

        {detailsTile !== null && (
          <TileDetails
            tileIndex={detailsTile}
            view={view}
            onClose={() => setDetailsTile(null)}
            actingPlayerId={current?.id}
            busy={busy}
            onAct={onManageAct}
          />
        )}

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
      <aside className="side">
        <PlayerPanel view={view} onTileClick={setDetailsTile} />
        <GameLog log={log} />
      </aside>
    </main>
  );
}
