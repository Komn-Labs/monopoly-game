import { useCallback, useState } from "react";
import type { GameAction, PlayerId, TurnActionType } from "@game/shared";
import { Board } from "../board/Board.js";
import { AuctionDialog } from "../dialogs/AuctionDialog.js";
import { BuyDialog } from "../dialogs/BuyDialog.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { TileDetails } from "../dialogs/TileDetails.js";
import { TradeDialog } from "../dialogs/TradeDialog.js";
import { TradePending } from "../dialogs/TradePending.js";
import { canOfferTrade } from "../dialogs/tradeInfo.js";
import { Dice } from "../game/Dice.js";
import { ActionBar } from "../game/ActionBar.js";
import { AUCTION_MS, CARD_MS, type LocalGamePlaying } from "../game/useLocalGame.js";
import { PlayerPanel } from "../panels/PlayerPanel.js";
import { PropertiesPanel } from "../panels/PropertiesPanel.js";
import { useNewFullSets } from "../game/useNewFullSets.js";
import { setSoundOn, soundOn } from "../game/sound.js";
import { useServerConnected } from "../socket.js";

export function GameScreen({ game }: { game: LocalGamePlaying }) {
  const connected = useServerConnected();
  const { state, view, dice, rolling, busy, available, error, seed, card, van, dismissCard, act, leaveGame } = game;
  const [sound, setSound] = useState(soundOn);
  const newSets = useNewFullSets(view);
  const current = view.players[view.currentPlayerIndex];
  // The Buy dialog takes over the buy and decline buttons once the piece has arrived.
  const buyDialogOpen = !busy && state.turn.stage.type === "awaitingBuyDecision";
  // Any player may bid, so the auction window stays up while a bid plays (its buttons wait).
  const auctionOpen = state.turn.stage.type === "auction";
  const onAct = useCallback((type: TurnActionType) => void act(type), [act]);
  const [detailsTile, setDetailsTile] = useState<number | null>(null);
  // The trade builder: who the Trade button was clicked on, while it is open.
  const [tradeWith, setTradeWith] = useState<PlayerId | null>(null);
  const tradeStage = state.turn.stage.type === "trade" ? state.turn.stage : null;
  const canTrade = !busy && current !== undefined && canOfferTrade(state, current.id);
  // The window closes by itself once the engine can't take an offer (say, after one is sent).
  const tradeOpen = tradeWith !== null && canTrade && current !== undefined;
  const onTileAct = useCallback((action: GameAction) => void act(action), [act]);

  return (
    <main className="app game">
      <Board
        players={view.players}
        currentPlayerId={current?.id}
        properties={view.properties}
        onTileClick={setDetailsTile}
        van={van}
        newSets={newSets}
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
          policeComing={van !== null}
          dialogOpen={buyDialogOpen || auctionOpen || card !== null || detailsTile !== null || tradeOpen || tradeStage !== null}
          color={current?.color}
          onAct={onAct}
        />

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        {buyDialogOpen && <BuyDialog state={state} available={available} onAct={onAct} />}

        {auctionOpen && (
          <AuctionDialog
            state={state}
            busy={busy}
            countdownMs={AUCTION_MS}
            onBid={(playerId, amount) => void act({ type: "bid", amount }, playerId)}
          />
        )}

        {tradeOpen && (
          <TradeDialog
            state={state}
            fromId={current.id}
            initialPartnerId={tradeWith}
            busy={busy}
            onSend={(action) => {
              setTradeWith(null);
              void act(action);
            }}
            onClose={() => setTradeWith(null)}
          />
        )}

        {tradeStage && !busy && (
          <TradePending
            state={state}
            offer={tradeStage.offer}
            busy={busy}
            onCancel={(playerId) => void act({ type: "cancelTrade" }, playerId)}
          />
        )}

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
          <TileDetails
            tileIndex={detailsTile}
            view={view}
            onClose={() => setDetailsTile(null)}
            actingPlayerId={current?.id}
            busy={busy}
            onAct={onTileAct}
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
            aria-pressed={sound}
            onClick={() => {
              setSoundOn(!sound);
              setSound(!sound);
            }}
          >
            {sound ? "🔊 Sound on" : "🔇 Sound off"}
          </button>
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
        <PlayerPanel view={view} trade={{ enabled: canTrade, onOpen: setTradeWith }} />
        {/* The game log is kept (and saved) but shown only when the game ends (step 5.4). */}
        {current && <PropertiesPanel view={view} player={current} busy={busy} newSets={newSets} onTileClick={setDetailsTile} />}
      </aside>
    </main>
  );
}
