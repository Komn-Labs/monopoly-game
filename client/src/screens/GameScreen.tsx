import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { InstallButton } from "../app/InstallButton.js";
import { NotifySwitch } from "../app/Notify.js";
import { findOffer, getCurrentPlayer, wordsOf, type GameAction, type GameState, type PlayerId, type TurnActionType } from "@game/shared";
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
import type { TradeDraft } from "../dialogs/tradeInfo.js";
import { canOfferTrade } from "../dialogs/tradeInfo.js";
import { Dice } from "../game/Dice.js";
import { ActionBar } from "../game/ActionBar.js";
import { AUCTION_MS, CARD_MS } from "../game/usePlayback.js";
import type { GamePlaying } from "../game/gamePlaying.js";
import { OffersPanel } from "../panels/OffersPanel.js";
import { CallMark } from "../panels/CallBar.js";
import { ChatPanel } from "../panels/ChatPanel.js";
import { PlayerPanel } from "../panels/PlayerPanel.js";
import { PropertiesPanel } from "../panels/PropertiesPanel.js";
import { useNewFullSets } from "../game/useNewFullSets.js";
import { setSoundOn, soundOn, wakeSound } from "../game/sound.js";
import { useServerConnected } from "../socket.js";
import { actsAs, offersToAnswer } from "../game/viewer.js";
import { questionFor, type Asked } from "../game/questions.js";
import { ResultsScreen } from "./ResultsScreen.js";
import { TurnFigure } from "../board/Pieces.js";
import { PlayerPortrait } from "../board/PlayerToken.js";
import { useSheets } from "../loading/sheets.js";
import { useLook } from "../themes/ThemeRoot.js";
import { GameMenu } from "../panels/GameMenu.js";
import { turnHeading, waitingLine } from "../game/turnText.js";
import { ConnectionBanner, RemovedNotice } from "./ErrorScreens.js";
import { removalToShow } from "../game/problems.js";
import { useFoldedChat, usePhoneLayout, useTouchScreen } from "../game/usePhoneLayout.js";
import { TapTips } from "../panels/TapTips.js";
import { useBoardZoom } from "../game/useBoardZoom.js";
import { KickWords, NewsLine, PhoneIcon, PlayerRow, Sheet } from "../panels/PhoneParts.js";
import { AwaySheet } from "../panels/AwaySheet.js";
import { GameLog } from "../panels/GameLog.js";
import { buzz, canFillScreen, canVibrate, setVibrationOn, toggleFillScreen, useBuzzWhen, useScreenAwake, vibrationOn } from "../game/phoneFeatures.js";
import { GAME_NAME } from "../name.js";

/** A placeholder: the game has no name yet. */

/** What a sheet on a phone shows: a player's properties, the trades, the game log, the chat or the menu. */
type PhoneSheet = { kind: "properties"; playerId: PlayerId } | { kind: "trade" | "history" | "chat" | "menu" };

const YOUR_TURN_BUZZ = [70, 60, 70];

/** On a phone, how long a turn with nothing left to do waits before it passes by itself. */
export const PASS_TURN_MS = 2000;

export function GameScreen({ game }: { game: GamePlaying }) {
  const connected = useServerConnected();
  // The game's name stands in the columns beside the board.
  const look = useLook();
  // A phone (upright, or on its side): the players over the board, the rest in sheets (8.4).
  const phone = usePhoneLayout();
  // Online: the chat opens as a sheet, on a phone and where there is no room for it beside the board (13.6).
  const folded = useFoldedChat();
  const chatFolded = phone || folded;
  const touch = useTouchScreen();
  const [sheet, setSheet] = useState<PhoneSheet | null>(null);
  const { state, view, dice, rolling, tumble, busy, error, seed, card, van, effects, news, dismissNews } = game;
  const { me, act, leaveGame, endCelebration, looking, lookAt } = game;
  // Whether this screen plays the player whose turn it is (on one screen, always).
  const myTurn = actsAs(me, getCurrentPlayer(state).id);
  // A bot plays by itself: on a screen shared by several people nobody answers its offers, and its turn is only waited for.
  const isBot = (playerId: PlayerId | undefined) => state.players.find((p) => p.id === playerId)?.bot === true;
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
  // For someone who came straight here: a reload, or watching.
  useSheets(look, view.players.map((player) => player.color));
  const newSets = useNewFullSets(view);
  const current = view.players[view.currentPlayerIndex];
  // The Buy dialog takes over the buy and decline buttons once the piece has arrived.
  const buyDialogOpen = !busy && myTurn && state.turn.stage.type === "awaitingBuyDecision";
  // Income Tax is asked about on its card.
  const taxDialogOpen = !busy && myTurn && state.turn.stage.type === "awaitingTaxChoice";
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
  const tradeDraft = useRef<TradeDraft | null>(null);
  const tradeOpen = tradeWith !== null && canTrade && current !== undefined;
  const onTileAct = useCallback((action: GameAction) => void act(action), [act]);
  // Online, this screen's own player taken out of the game is told why, once it has played (7.6).
  const removal = removalToShow(view, me);
  const [watchingOn, setWatchingOn] = useState(false);
  const removedNotice = removal && !busy && !watchingOn ? removal : null;

  // The others see the card too while one decides. It must not hide what this screen has to tell its own player.
  const inTrouble = error !== null || removedNotice !== null || (game.connections !== undefined && (!connected || game.outOfStep === true));
  const saleToWatch = !inTrouble ? watchedSale(state, me, busy) : null;

  // The offer window: which waiting offer it shows, and whether its builder is changing it.
  const [offerWindow, setOfferWindow] = useState<{ offerId: number; changing: boolean } | null>(null);
  // Offers already waiting when the screen opens (after a reload) stay in the list; only new ones pop up.
  const [poppedUpTo, setPoppedUpTo] = useState(() => state.nextOfferId - 1);
  // Gone from the state (answered, withdrawn or cancelled) means gone from the screen.
  const openOffer = offerWindow && !auctionOpen ? findOffer(state, offerWindow.offerId) : undefined;
  // A draft that was sent or put away is not the start of the next one.
  const building = tradeOpen ? "new" : openOffer && offerWindow?.changing ? openOffer.id : null;
  useEffect(() => () => void (tradeDraft.current = null), [building]);
  // Asked before going bankrupt, leaving or starting again. Once there is nothing left to ask it is gone for good.
  const [asked, setAsked] = useState<Asked | null>(null);
  const question = asked && questionFor(asked, state, view, me);
  if (asked && !question) setAsked(null);
  // Reading what they missed (13.4) counts as a window: their turn doesn't pass, and no offer pops up under it.
  const boardClear =
    !game.away && !busy && !auctionOpen && !buyDialogOpen && !taxDialogOpen && card === null && van === null && detailsTile === null && !tradeOpen && !openOffer && !question;

  // Pinch and double-tap to look closer at the board (13.5). It is at rest, and can't be zoomed, while a piece moves or a card or window is open.
  const longPress = useCallback((tile: number) => {
    buzz(30);
    setDetailsTile(tile);
  }, []);
  const boardZoom = useBoardZoom({ enabled: phone, blocked: !boardClear || saleToWatch !== null || removedNotice !== null || state.status !== "playing", onLongPress: longPress });

  // A window this player must look at closes the sheet over it, also with another window open already (a drawn card only
  // shows, so it doesn't). As the window opens, not after: the sheet keeps the focus out of what is behind it.
  const windows = [auctionOpen && "auction", buyDialogOpen && "buy", taxDialogOpen && "tax", detailsTile !== null && `tile ${detailsTile}`, tradeOpen && "trade", openOffer && `offer ${openOffer.id}`, question && "question"]
    .filter(Boolean)
    .join();
  const [windowsSeen, setWindowsSeen] = useState(windows);
  if (windows !== windowsSeen) {
    setWindowsSeen(windows);
    const before = windowsSeen.split(",");
    if (sheet && windows.split(",").some((name) => name !== "" && !before.includes(name))) setSheet(null);
  }
  // The same card again from a sheet over it: nothing new opens, but the sheet is in its way.
  const openTile = useCallback((tile: number) => {
    setSheet(null);
    setDetailsTile(tile);
  }, []);
  // What was there when the chat and the trades were last looked at: anything else gets a dot.
  const chatCount = game.chat?.messages.length ?? 0;
  const tradeNews = [...view.offers.map((offer) => offer.id), ...news].join("|");
  const [seenChat, setSeenChat] = useState(chatCount);
  const [seenTrades, setSeenTrades] = useState(tradeNews);
  if ((sheet?.kind === "chat" || !chatFolded) && seenChat !== chatCount) setSeenChat(chatCount);
  if (sheet?.kind === "trade" && seenTrades !== tradeNews) setSeenTrades(tradeNews);
  // Online, the phone buzzes when the game waits for this player; and the screen stays on while it plays.
  const [vibration, setVibration] = useState(vibrationOn);
  useBuzzWhen(phone && me !== null && game.seed === null && myTurn && !busy && state.status === "playing", YOUR_TURN_BUZZ);
  useScreenAwake((phone || touch) && state.status === "playing");
  // A phone has no End turn: once the player's turn has nothing left to do, it passes by itself after a moment.
  // It waits while they look at a card, a sheet or the board close up (to build or trade first) and while they owe (End turn waits for the debt).
  const turnDone =
    phone &&
    myTurn &&
    boardClear &&
    state.status === "playing" &&
    available.includes("endTurn") &&
    !available.includes("roll") &&
    game.outOfStep !== true &&
    (game.connections === undefined || connected);
  const passTurn = turnDone && !boardZoom.zoomed && sheet === null;
  // Until then the button they have nowhere else: online the others wait, and the turn clock goes on.
  const endTurn = turnDone && !passTurn && (
    <button type="button" className="phone-tool" onClick={() => onAct("endTurn")}>
      End turn
    </button>
  );
  const kick = game.connections?.kick ?? null;
  const kicked = kick && view.players.find((p) => p.id === kick.playerId && !p.bankrupt);
  const kickWords = kick && kicked && <KickWords kick={kick} name={kicked.id === me ? null : kicked.name} />;
  useEffect(() => {
    if (!passTurn) return;
    const timer = setTimeout(() => onAct("endTurn"), PASS_TURN_MS);
    return () => clearTimeout(timer);
  }, [passTurn, state, onAct]);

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
    // It waits while they write in the chat, whose sheet it would close.
    const offer = boardClear && sheet?.kind !== "chat" ? nextPopup(offersToAnswer(me, state.offers).filter((o) => !isBot(o.to)), poppedUpTo) : undefined;
    if (offer) showOffer(offer.id);
  }, [boardClear, sheet, me, state.offers, poppedUpTo, showOffer]);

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
      inSheet={phone}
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

  const connectedOrLocal = game.connections === undefined || connected;
  const colorOf = (id: PlayerId) => view.players.find((p) => p.id === id)?.color;
  const board = (
    <Board
      words={wordsOf(view)}
      players={view.players}
      currentPlayerId={current?.id}
      properties={view.properties}
      onTileClick={setDetailsTile}
      van={van}
      travel={game.travel}
      newSets={newSets}
      effects={effects}
    >
      {current && (
        <p className="turn" aria-live="polite">
          {/* A new one each turn, so a theme's figure moves when the turn passes. */}
          <TurnFigure key={current.id} color={current.color} />
          <strong>{turnHeading(view, me)}</strong>
        </p>
      )}

      {/* A finger taps the dice to roll them, on a phone or a tablet. */}
      <Dice dice={dice} tumble={tumble} onTap={(phone || touch) && boardClear && !game.outOfStep && connectedOrLocal && available.includes("roll") ? () => onAct("roll") : undefined} />

      <ActionBar
        state={state}
        available={available}
        busy={busy}
        rolling={rolling}
        readingCard={card !== null}
        fetching={van && look.fetches.coming}
        dialogOpen={buyDialogOpen || taxDialogOpen || auctionOpen || card !== null || detailsTile !== null || tradeOpen || openOffer !== undefined || question !== null}
        color={current?.color}
        onAct={onAct}
        onBlocked={onBlocked}
        nudge={nudge}
        onShowResults={() => setLookingAtBoard(false)}
        waiting={myTurn && !isBot(current?.id) ? null : waitingLine(view, me)}
        offline={game.connections !== undefined && !connected}
        phone={phone}
        touch={touch}
      />

      {game.connections && <ConnectionBanner outOfStep={game.outOfStep} watching={game.watching} />}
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
          kept={tradeDraft}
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
          kept={tradeDraft}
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

    </Board>
  );

  const menu = (
    <GameMenu
      state={state}
      view={view}
      me={me}
      busy={busy}
      watching={game.watching}
      // Online the name stands over the chat.
      title={(!game.chat || folded) && !phone ? GAME_NAME : undefined}
      seed={seed}
      sound={sound}
      onSound={() => {
        setSoundOn(!sound);
        setSound(!sound);
      }}
      onAsk={setAsked}
      onBlocked={onBlocked}
      onLeave={leaveGame}
      chat={
        game.chat && folded && !phone ? (
          <button type="button" className="link-button game-menu__chat" onClick={() => setSheet({ kind: "chat" })}>
            Chat
            {chatCount !== seenChat && <span className="phone-dot" role="img" aria-label="New messages" />}
            <CallMark call={game.chat.call} />
          </button>
        ) : undefined
      }
      notify={me !== null && !game.watching ? <NotifySwitch className="link-button" /> : undefined}
    />
  );
  const players = (
    <PlayerPanel
      view={view}
      trade={myTurn && !isBot(current?.id) ? { enabled: canTrade, onOpen: openBuilder } : undefined}
      nudge={nudge}
      connections={game.connections}
      me={me}
    />
  );
  // The game log is kept (and saved) but shown only on the results page.
  const properties = current && (
    <PropertiesPanel view={view} player={current} isMe={me === current.id} mine={actsAs(me, current.id)} busy={busy} newSets={newSets} onTileClick={setDetailsTile} />
  );

  // What the player missed while away (13.4), said once, over whichever layout is shown.
  const awaySheet = game.away && game.dismissAway ? <AwaySheet summary={game.away} onClose={game.dismissAway} /> : null;
  const tapTips = touch && <TapTips />;
  const chatSheet = (foot?: ReactNode) =>
    sheet?.kind === "chat" &&
    game.chat &&
    chatFolded && (
      <Sheet title="Chat" onClose={() => setSheet(null)} foot={foot}>
        <ChatPanel chat={game.chat} colorOf={colorOf} drawn />
      </Sheet>
    );

  if (phone) {
    // On one screen "mine" is whoever's turn it is; online, this screen's own player.
    const mine = (me !== null ? view.players.find((p) => p.id === me) : undefined) ?? current;
    const shown = sheet?.kind === "properties" ? view.players.find((p) => p.id === sheet.playerId) : undefined;
    const close = () => setSheet(null);
    // Under what a sheet shows: their turn waits for them.
    const foot = endTurn && (
      <>
        {kickWords || <p>{me === null && current ? `${current.name}’s turn isn’t over yet.` : "Your turn isn’t over yet."}</p>}
        {endTurn}
      </>
    );
    const others = view.players.filter((p) => !p.bankrupt && p.id !== current?.id);
    return (
      <main className={`app game game--phone ${game.chat ? "game--chat" : ""}`}>
        <header className="phone-top">
          <button type="button" className="phone-round" aria-label="Menu" onClick={() => setSheet({ kind: "menu" })}>
            <PhoneIcon name="menu" />
          </button>
          <h1 className="phone-top__title">{GAME_NAME}</h1>
          {game.chat ? (
            <button type="button" className="phone-round" aria-label="Chat" onClick={() => setSheet({ kind: "chat" })}>
              <PhoneIcon name="chat" />
              {chatCount !== seenChat && <span className="phone-dot" role="img" aria-label="New messages" />}
              <CallMark call={game.chat.call} />
            </button>
          ) : (
            <span className="phone-round phone-round--empty" aria-hidden />
          )}
        </header>
        <PlayerRow view={view} me={me} onOpen={(playerId) => setSheet({ kind: "properties", playerId })} />
        {/* The board takes the room left between the players and the news, whatever size the text is. */}
        <div className="phone-stage" {...boardZoom.stageProps}>
          <div className="phone-zoom" style={boardZoom.boardStyle}>
            {board}
          </div>
        </div>
        {/* In the news' place while zoomed (on the board it would lie over a corner), or while the others may vote a player out. */}
        {boardZoom.zoomed || kickWords ? (
          <div className="phone-news phone-news--tools">
            {kickWords}
            {boardZoom.zoomed && (
              <button type="button" className="phone-tool phone-zoom__out" onClick={boardZoom.reset}>
                Zoom out
              </button>
            )}
            {endTurn}
          </div>
        ) : (
          <NewsLine log={game.log} view={view} />
        )}
        <nav className="phone-bar" aria-label="Game">
          {mine && (
            <button type="button" className="phone-bar__button" onClick={() => setSheet({ kind: "properties", playerId: mine.id })}>
              <PhoneIcon name="properties" />
              Properties
            </button>
          )}
          <button type="button" className="phone-bar__button" onClick={() => setSheet({ kind: "trade" })}>
            <PhoneIcon name="trade" />
            Trade
            {view.offers.length > 0 ? (
              <span className="phone-count">{view.offers.length}</span>
            ) : (
              tradeNews !== seenTrades && tradeNews !== "" && <span className="phone-dot" role="img" aria-label="New" />
            )}
          </button>
          <button type="button" className="phone-bar__button" onClick={() => setSheet({ kind: "history" })}>
            <PhoneIcon name="history" />
            History
          </button>
        </nav>

        {sheet?.kind === "properties" && shown && (
          <Sheet title={me === shown.id ? "Your properties" : `${shown.name}’s properties`} onClose={close} foot={foot}>
            <div className="sheet__players" role="group" aria-label="Whose properties">
              {view.players.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  className="sheet__player"
                  aria-pressed={player.id === shown.id}
                  aria-label={player.name}
                  style={{ "--player-color": player.color } as CSSProperties}
                  onClick={() => setSheet({ kind: "properties", playerId: player.id })}
                >
                  <PlayerPortrait look={look} color={player.color} />
                </button>
              ))}
            </div>
            <PropertiesPanel view={view} player={shown} isMe={me === shown.id} mine={actsAs(me, shown.id)} busy={busy} newSets={newSets} onTileClick={openTile} />
          </Sheet>
        )}
        {sheet?.kind === "trade" && (
          <Sheet title="Trade" onClose={close} foot={foot}>
            {myTurn && current && (
              <div className="sheet__section">
                <h3 className="sheet__heading">Offer a trade to</h3>
                <div className="sheet__partners">
                  {others.map((player) => (
                    <button
                      key={player.id}
                      type="button"
                      className="sheet__partner"
                      disabled={!canTrade}
                      style={{ "--player-color": player.color } as CSSProperties}
                      onClick={() => openBuilder(player.id)}
                    >
                      <PlayerPortrait look={look} color={player.color} />
                      {player.name}
                    </button>
                  ))}
                </div>
                {!canTrade && <p className="sheet__note">You can offer a trade before you roll or at the end of your turn.</p>}
              </div>
            )}
            {offersPanel}
          </Sheet>
        )}
        {sheet?.kind === "history" && (
          <Sheet title="History" onClose={close} foot={foot}>
            <GameLog log={game.log} />
          </Sheet>
        )}
        {chatSheet(foot)}
        {sheet?.kind === "menu" && (
          <Sheet title="Menu" onClose={close} foot={foot}>
            {menu}
            <div className="sheet__switches">
              {canVibrate() && (
                <button
                  type="button"
                  className="sheet__switch"
                  aria-pressed={vibration}
                  onClick={() => {
                    setVibrationOn(!vibration);
                    setVibration(!vibration);
                  }}
                >
                  {vibration ? "Vibration on" : "Vibration off"}
                </button>
              )}
              {canFillScreen() && (
                <button type="button" className="sheet__switch" onClick={toggleFillScreen}>
                  Full screen
                </button>
              )}
              <InstallButton className="sheet__switch" />
            </div>
          </Sheet>
        )}
        {awaySheet}
        {tapTips}
      </main>
    );
  }

  return (
    <main className={`app game ${game.chat && !folded ? "game--chat" : ""}`}>
      {/* Online: the chat stands to the left of the board, not on it, or opens from the menu. */}
      {game.chat && !folded && (
        <aside className="chat-column">
          <h1 className="game-menu__title">{GAME_NAME}</h1>
          <ChatPanel chat={game.chat} colorOf={colorOf} drawn title="Chat" />
        </aside>
      )}
      {board}
      <aside className="side">
        {menu}
        <div className="side__frame">
          {players}
          {properties}
          {offersPanel}
        </div>
      </aside>
      {chatSheet()}
      {awaySheet}
      {tapTips}
    </main>
  );
}
