import { useCallback, useEffect, useState } from "react";
import { findOffer, getCurrentPlayer, type GameAction, type GameState, type PlayerId, type TurnActionType } from "@game/shared";
import { Board } from "../board/Board.js";
import { AuctionDialog } from "../dialogs/AuctionDialog.js";
import { BuyDialog, WatchedSale } from "../dialogs/BuyDialog.js";
import { watchedSale } from "../dialogs/buyInfo.js";
import { TaxDialog } from "../dialogs/TaxDialog.js";
import { CardPopup } from "../dialogs/CardPopup.js";
import { OfferDialog } from "../dialogs/OfferDialog.js";
import { QuestionDialog } from "../dialogs/QuestionDialog.js";
import { nextPopup } from "../dialogs/offerInfo.js";
import { TileDetails } from "../dialogs/TileDetails.js";
import { TradeDialog } from "../dialogs/TradeDialog.js";
import { canOfferTrade } from "../dialogs/tradeInfo.js";
import { Dice } from "../game/Dice.js";
import { ActionBar } from "../game/ActionBar.js";
import { AUCTION_MS, CARD_MS } from "../game/usePlayback.js";
import type { GamePlaying } from "../game/gamePlaying.js";
import { OffersPanel } from "../panels/OffersPanel.js";
import { ChatPanel } from "../panels/ChatPanel.js";
import { PlayerPanel } from "../panels/PlayerPanel.js";
import { PropertiesPanel } from "../panels/PropertiesPanel.js";
import { useNewFullSets } from "../game/useNewFullSets.js";
import { setSoundOn, soundOn, wakeSound } from "../game/sound.js";
import { voicePlayer } from "../game/voicePlayer.js";
import { useServerConnected } from "../socket.js";
import { actsAs, offersToAnswer } from "../game/viewer.js";
import { questionFor, type Asked } from "../game/questions.js";
import { ResultsScreen } from "./ResultsScreen.js";
import { TurnFigure } from "../board/Pieces.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { useLook } from "../themes/ThemeRoot.js";
import { GameMenu } from "../panels/GameMenu.js";
import { turnHeading, waitingLine } from "../game/turnText.js";
import { ConnectionBanner, RemovedNotice } from "./ErrorScreens.js";
import { removalToShow } from "../game/problems.js";

/** A placeholder: the game has no name yet. */
const TITLE = "Board Game";

export function GameScreen({ game }: { game: GamePlaying }) {
  const connected = useServerConnected();
  // A theme with pictures has the name in the columns; General has it in the middle of the board.
  const look = useLook();
  const { state, view, dice, rolling, tumble, busy, error, seed, card, van, effects, news, dismissNews } = game;
  const { me, act, leaveGame, endCelebration, looking, lookAt } = game;
  // Whether this screen plays the player whose turn it is (on one screen, always).
  const myTurn = actsAs(me, getCurrentPlayer(state).id);
  const available = myTurn ? game.available : [];
  // Once the game is won the results take the board's place, until "Look at the board".
  const [lookingAtBoard, setLookingAtBoard] = useState(false);
  const showResults = state.status === "finished" && !busy && !lookingAtBoard;
  // Faded buttons pressed by a player who owes, counted until something changes.
  const [nudged, setNudged] = useState<{ at: GameState; count: number } | null>(null);
  const nudge = nudged?.at === state ? nudged.count : 0;
  const onBlocked = useCallback(
    () => setNudged((last) => ({ at: state, count: last?.at === state ? last.count + 1 : 1 })),
    [state],
  );
  const [sound, setSound] = useState(soundOn);
  useEffect(() => {
    const events = ["click", "keydown"] as const;
    events.forEach((event) => document.addEventListener(event, wakeSound, true));
    return () => events.forEach((event) => document.removeEventListener(event, wakeSound, true));
  }, []);
  const newSets = useNewFullSets(view);
  const current = view.players[view.currentPlayerIndex];
  // The Buy dialog takes over the buy and decline buttons once the piece has arrived.
  const buyDialogOpen = !busy && myTurn && state.turn.stage.type === "awaitingBuyDecision";
  // A theme with pictures asks about Income Tax on its card; General beside the dice (ActionBar).
  const taxDialogOpen = look !== null && !busy && myTurn && state.turn.stage.type === "awaitingTaxChoice";
  // Any player may bid, so the auction window stays up while a bid plays (its buttons wait).
  const auctionOpen = state.turn.stage.type === "auction";
  const onAct = useCallback((type: TurnActionType) => void act(type), [act]);
  const [detailsTile, setDetailsTile] = useState<number | null>(null);
  // A drawn card is on screen for a few seconds only: an open tile would hide it. One opened after it stays.
  useEffect(() => {
    if (card) setDetailsTile(null);
  }, [card]);
  // The trade builder: who the Trade button was clicked on, while it is open.
  const [tradeWith, setTradeWith] = useState<PlayerId | null>(null);
  const canTrade = !busy && myTurn && current !== undefined && canOfferTrade(state, current.id);
  // The window closes by itself once the engine can't take an offer (say, when the turn moves on).
  const tradeOpen = tradeWith !== null && canTrade && current !== undefined;
  const onTileAct = useCallback((action: GameAction) => void act(action), [act]);
  // Online, this screen's own player taken out of the game is told why, once it has played (7.6).
  const removal = removalToShow(view, me);
  const [watchingOn, setWatchingOn] = useState(false);
  const removedNotice = removal && !busy && !watchingOn ? removal : null;

  // The others see the card too while one decides. It must not hide what this screen has to tell its own player.
  const inTrouble = error !== null || removedNotice !== null || (game.connections !== undefined && (!connected || game.outOfStep === true));
  const saleToWatch = look && !inTrouble ? watchedSale(state, me, busy) : null;

  // The offer window: which waiting offer it shows, and whether its builder is changing it.
  const [offerWindow, setOfferWindow] = useState<{ offerId: number; changing: boolean } | null>(null);
  // Offers already waiting when the screen opens (after a reload) stay in the list; only new ones pop up.
  const [poppedUpTo, setPoppedUpTo] = useState(() => state.nextOfferId - 1);
  // Gone from the state (answered, withdrawn or cancelled) means gone from the screen.
  const openOffer = offerWindow && !auctionOpen ? findOffer(state, offerWindow.offerId) : undefined;
  // Asked before going bankrupt, leaving or starting again. Once there is nothing left to ask it is gone for good.
  const [asked, setAsked] = useState<Asked | null>(null);
  const question = asked && questionFor(asked, state, view, me);
  if (asked && !question) setAsked(null);
  const boardClear =
    !busy && !auctionOpen && !buyDialogOpen && !taxDialogOpen && card === null && van === null && detailsTile === null && !tradeOpen && !openOffer && !question;

  // Online, the others are told which offer this player has open, so its sender sees it is being read.
  const openOfferId = openOffer?.id ?? null;
  useEffect(() => lookAt?.(openOfferId), [lookAt, openOfferId]);
  useEffect(() => () => lookAt?.(null), [lookAt]);

  const showOffer = useCallback((offerId: number) => {
    setTradeWith(null);
    setOfferWindow({ offerId, changing: false });
    setPoppedUpTo((upTo) => Math.max(upTo, offerId));
  }, []);
  const closeOffer = () => setOfferWindow(null);
  const openBuilder = (playerId: PlayerId) => {
    closeOffer();
    setTradeWith(playerId);
  };

  // A new or changed offer pops up for the player who must answer, once nothing else is in the way.
  useEffect(() => {
    // Only for the player who must answer it.
    const offer = boardClear ? nextPopup(offersToAnswer(me, state.offers), poppedUpTo) : undefined;
    if (offer) showOffer(offer.id);
  }, [boardClear, me, state.offers, poppedUpTo, showOffer]);

  // Offers wait for an auction to end, so no answer restarts its countdown.
  const offersPanel = (
    <OffersPanel
      view={view}
      news={news}
      onDismissNews={dismissNews}
      onOpen={showOffer}
      waitReason={auctionOpen ? "Wait for the auction to end" : busy ? "Wait for the move to finish" : null}
      canWithdraw={(offer) => actsAs(me, offer.from)}
      // Online, the sender sees when the player it is made to has it open.
      isBeingRead={(offer) => me !== null && me === offer.from && looking?.[offer.to] === offer.id}
      onWithdraw={(offerId, fromId) => void act({ type: "cancelTrade", offerId }, fromId)}
    />
  );

  if (showResults) {
    return (
      <ResultsScreen
        game={game}
        onLookAtBoard={() => {
          endCelebration();
          setLookingAtBoard(true);
        }}
      />
    );
  }

  return (
    <main className={`app game ${game.chat ? "game--chat" : ""}`}>
      {/* Online: the chat stands to the left of the board, not on it. */}
      {game.chat && (
        <aside className="chat-column">
          {look && <h1 className="game-menu__title">{TITLE}</h1>}
          <ChatPanel
            chat={game.chat}
            colorOf={(id) => view.players.find((p) => p.id === id)?.color}
            drawn={look !== null}
            title={look ? "Chat" : undefined}
          />
        </aside>
      )}
      <Board
        players={view.players}
        currentPlayerId={current?.id}
        properties={view.properties}
        onTileClick={setDetailsTile}
        van={van}
        travel={game.travel}
        newSets={newSets}
        effects={effects}
      >
        {!look && <h1 className="board__title">{TITLE}</h1>}

        {current && (
          <p className="turn" aria-live="polite">
            {/* A new one each turn, so a theme's figure moves when the turn passes. */}
            {look ? <TurnFigure key={current.id} color={current.color} /> : <PlayerToken color={current.color} className="turn__dot" />}
            <strong>{turnHeading(view, me)}</strong>
          </p>
        )}

        <Dice dice={dice} tumble={tumble} />

        <ActionBar
          state={state}
          available={available}
          busy={busy}
          rolling={rolling}
          readingCard={card !== null}
          policeComing={van !== null}
          dialogOpen={buyDialogOpen || taxDialogOpen || auctionOpen || card !== null || detailsTile !== null || tradeOpen || openOffer !== undefined || question !== null}
          color={current?.color}
          onAct={onAct}
          onBlocked={onBlocked}
          nudge={nudge}
          onShowResults={() => setLookingAtBoard(false)}
          waiting={myTurn ? null : waitingLine(view, me)}
          offline={game.connections !== undefined && !connected}
        />

        {game.connections && <ConnectionBanner outOfStep={game.outOfStep} />}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {removedNotice && <RemovedNotice reason={removedNotice} onWatch={() => setWatchingOn(true)} onLeave={leaveGame} />}

        {saleToWatch !== null && <WatchedSale state={state} tileIndex={saleToWatch} />}

        {buyDialogOpen && <BuyDialog state={state} available={available} onAct={onAct} />}

        {taxDialogOpen && (
          <TaxDialog state={state} available={available} offline={game.connections !== undefined && !connected} onAct={onAct} />
        )}

        {auctionOpen && (
          <AuctionDialog
            state={state}
            me={me}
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

        {openOffer && !offerWindow?.changing && (
          <OfferDialog
            key={openOffer.id}
            state={state}
            offer={openOffer}
            me={me}
            busy={busy}
            escapeCloses={detailsTile === null}
            onAnswer={(type, playerId) => {
              closeOffer();
              void act({ type, offerId: openOffer.id }, playerId);
            }}
            onChange={() => setOfferWindow({ offerId: openOffer.id, changing: true })}
            onClose={closeOffer}
          />
        )}

        {openOffer && offerWindow?.changing && (
          <TradeDialog
            key={openOffer.id}
            state={state}
            fromId={openOffer.to}
            initialPartnerId={openOffer.from}
            answering={openOffer}
            escapeCloses={detailsTile === null}
            busy={busy}
            onSend={(action) => {
              closeOffer();
              void act(action, openOffer.to);
            }}
            onClose={() => setOfferWindow({ offerId: openOffer.id, changing: false })}
          />
        )}

        {card && (
          <CardPopup card={card} view={view} autoMs={CARD_MS} />
        )}

        {detailsTile !== null && (
          <TileDetails
            tileIndex={detailsTile}
            view={view}
            onClose={() => setDetailsTile(null)}
            actingPlayerId={myTurn ? current?.id : undefined}
            busy={busy}
            onAct={onTileAct}
          />
        )}

        {/* Last, so it lies over any other window. */}
        {asked && question && (
          <QuestionDialog
            question={question}
            busy={busy && asked.about === "bankruptcy"}
            onClose={() => setAsked(null)}
            onGo={() => {
              setAsked(null);
              if (asked.about === "bankruptcy") onAct("declareBankruptcy");
              else leaveGame();
            }}
          />
        )}

        {!look && (
          <p className="footer">
            <span className={`status ${connected ? "status--ok" : "status--bad"}`}>● Server {connected ? "connected" : "disconnected"}</span>
            {seed !== null && (
              <span className="seed" title="Add ?seed=… to the address to replay this game">
                Seed {seed}
              </span>
            )}
          </p>
        )}
      </Board>
      <aside className="side">
        <GameMenu
          state={state}
          view={view}
          me={me}
          busy={busy}
          watching={game.watching}
          // Online the name stands over the chat.
          title={look && !game.chat ? TITLE : undefined}
          seed={seed}
          sound={sound}
          onSound={() => {
            setSoundOn(!sound);
            if (sound) voicePlayer.clear();
            setSound(!sound);
          }}
          onAsk={setAsked}
          onBlocked={onBlocked}
          onLeave={leaveGame}
        />
        {/* A frame of its own in a theme with pictures; General lets its panels stand on the page. */}
        <div className="side__frame">
          <PlayerPanel
            view={view}
            trade={myTurn ? { enabled: canTrade, onOpen: openBuilder } : undefined}
            nudge={nudge}
            connections={game.connections}
            me={me}
          />
          {!look && offersPanel}
          {/* The game log is kept (and saved) but shown only on the results page. */}
          {current && (
            <PropertiesPanel view={view} player={current} isMe={me === current.id} mine={actsAs(me, current.id)} busy={busy} newSets={newSets} onTileClick={setDetailsTile} />
          )}
          {look && offersPanel}
        </div>
      </aside>
    </main>
  );
}
