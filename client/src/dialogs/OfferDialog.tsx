import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BOARD, getPlayer, type GameState, type Player, type TradeOffer, type TradeSide } from "@game/shared";
import { useLook, useSetColors } from "../themes/ThemeRoot.js";
import { TileGlyph } from "../board/TileIcons.js";
import { formatMoney } from "../game/format.js";
import { actsAs, type Viewer } from "../game/viewer.js";
import { GROUP_NAMES } from "./manageInfo.js";
import { offerOutcome } from "./tradeInfo.js";
import { SetLine, TradeHalf, TradePlayer, TradeSwap, TradeTileLine, TradeWindow } from "./TradeWindow.js";
import { actsFor, answerProblem, offerTiles, type AnswerType } from "./offerInfo.js";
import { PlayerToken } from "../board/PlayerToken.js";
import type { Look } from "../themes/look.js";

interface OfferDialogProps {
  /** The engine's state, with this offer waiting in it. */
  state: GameState;
  offer: TradeOffer;
  /** The player this screen plays (null: every player): only their buttons show. */
  me?: Viewer;
  /** Events are playing: the answers wait. */
  busy: boolean;
  /** False while another window is open on top, so Escape closes only that one. */
  escapeCloses?: boolean;
  /** Accept, decline or cancel: send it for the player named. */
  onAnswer: (type: Exclude<AnswerType, "counterTrade">, playerId: string) => void;
  /** Open the builder to change the offer and send it back. */
  onChange: () => void;
  /** Put the window away: the offer goes on waiting. */
  onClose: () => void;
}

/**
 * A waiting offer: what each side hands over, with the answers of the player it
 * is made to (accept, change, decline) and the sender's cancel. On one screen
 * both players share it, so every button says who it acts for; online each
 * player sees only their own buttons. Closing it answers nothing.
 */
export function OfferDialog({ state, offer, me = null, busy, escapeCloses = true, onAnswer, onChange, onClose }: OfferDialogProps) {
  const box = useRef<HTMLDivElement>(null);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const close = () => {
    onClose();
    opener?.focus?.();
  };

  // The window takes the focus, not a button: it can pop up by itself, and a
  // key already on its way mustn't accept a trade.
  useEffect(() => box.current?.focus(), []);

  useEffect(() => {
    if (!escapeCloses) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const look = useLook();
  const from = getPlayer(state, offer.from);
  const to = getPlayer(state, offer.to);
  if (!from || !to) return null;

  const answers = actsAs(me, offer.to);
  const cancels = actsAs(me, offer.from);
  // On one screen each button names the player it acts for.
  const who = (name: string) => (me === null ? `${name}: ` : "");
  const problem = (type: AnswerType) => answerProblem(state, offer, type);
  const blocked = (type: AnswerType) => busy || problem(type) !== null;

  if (look) {
    // Seen from the player who reads it; on one screen that is the one who must answer.
    const mine = !answers && cancels;
    const [left, right] = mine ? [from, to] : [to, from];
    const [gives, gets] = mine ? [offer.give, offer.get] : [offer.get, offer.give];
    const reads = answers || cancels;
    const outcome = offerOutcome(state, offer);
    const sets = (receiver: Player, whose: string) =>
      outcome?.sets[receiver.id]?.map((group) => (
        <SetLine key={group} look={look}>
          Completes {whose} {GROUP_NAMES[group].toLowerCase()} set
        </SetLine>
      ));
    return (
      <TradeWindow title={mine ? `Your offer to ${to.name}` : `An offer from ${from.name}`} titleId="offer-title" onClose={close} box={box}>
        <div className="deal__players">
          <TradePlayer look={look} player={left} you={reads} cashAfter={outcome?.cash[left.id] ?? null} />
          <TradeSwap look={look} ring />
          <TradePlayer look={look} player={right} you={false} cashAfter={outcome?.cash[right.id] ?? null} />
        </div>
        <div className="deal__halves">
          <OfferHalf look={look} title={reads ? "You give" : `${left.name} gives`} state={state} owner={left} side={gives}>
            {sets(right, `${right.name}’s`)}
          </OfferHalf>
          <OfferHalf look={look} title={reads ? "You receive" : `${right.name} gives`} state={state} owner={right} side={gets}>
            {sets(left, reads ? "your" : `${left.name}’s`)}
          </OfferHalf>
        </div>

        {answers && problem("acceptTrade") && (
          <p className="deal__note deal__note--problem" role="note">
            {problem("acceptTrade")}
          </p>
        )}
        {answers && (
          <div className="deal__actions">
            <button type="button" className="deal__button" disabled={blocked("declineTrade")} onClick={() => onAnswer("declineTrade", actsFor(offer, "declineTrade"))}>
              Decline
            </button>
            <button type="button" className="deal__button" disabled={blocked("counterTrade")} onClick={onChange}>
              Change offer
            </button>
            <button type="button" className="deal__button deal__button--gold" disabled={blocked("acceptTrade")} onClick={() => onAnswer("acceptTrade", actsFor(offer, "acceptTrade"))}>
              Accept
            </button>
          </div>
        )}
        <div className="deal__foot">
          {cancels && (
            <button type="button" className="link-button" disabled={blocked("cancelTrade")} onClick={() => onAnswer("cancelTrade", actsFor(offer, "cancelTrade"))}>
              {me === null ? `${from.name}: cancel this offer` : "Cancel this offer"}
            </button>
          )}
          <button type="button" className="link-button" onClick={close}>
            {answers ? "Answer later" : "Close"}
          </button>
        </div>
      </TradeWindow>
    );
  }

  return (
    <div className="dialog-backdrop">
      <div className="dialog trade offer" role="dialog" aria-modal="true" aria-labelledby="offer-title" tabIndex={-1} ref={box}>
        <h2 className="trade__title" id="offer-title">
          <PlayerToken color={to.color} className="turn__dot" /> {to.name}, a trade offer from {from.name}
        </h2>

        <div className="trade__columns">
          <OfferColumn state={state} owner={from} side={offer.give} />
          <OfferColumn state={state} owner={to} side={offer.get} />
        </div>

        {answers && problem("acceptTrade") && (
          <p className="dialog__reason" role="note">
            {problem("acceptTrade")}
          </p>
        )}

        {answers && (
          <div className="dialog__actions">
            <button
              className="roll-button"
              style={{ background: to.color }}
              disabled={blocked("acceptTrade")}
              onClick={() => onAnswer("acceptTrade", actsFor(offer, "acceptTrade"))}
            >
              {who(to.name)}Accept
            </button>
            <button className="secondary-button" disabled={blocked("counterTrade")} onClick={onChange}>
              {who(to.name)}Change offer
            </button>
            <button
              className="secondary-button"
              disabled={blocked("declineTrade")}
              onClick={() => onAnswer("declineTrade", actsFor(offer, "declineTrade"))}
            >
              {who(to.name)}Decline
            </button>
          </div>
        )}

        <div className="offer__foot">
          {cancels && (
            <button
              className="link-button"
              disabled={blocked("cancelTrade")}
              onClick={() => onAnswer("cancelTrade", actsFor(offer, "cancelTrade"))}
            >
              {me === null ? `${from.name}: cancel this offer` : "Cancel this offer"}
            </button>
          )}
          <button className="link-button" onClick={close}>
            Close, answer later
          </button>
        </div>
      </div>
    </div>
  );
}

interface OfferColumnProps {
  state: GameState;
  /** The player who hands these over. */
  owner: Player;
  side: TradeSide;
}

/** The same in a theme with pictures: a line for each thing that changes hands, and the set it completes. */
function OfferHalf({ look, title, state, owner, side, children }: OfferColumnProps & { look: Look; title: string; children?: ReactNode }) {
  const tiles = offerTiles(state, owner.id, side);
  const nothing = side.cash === 0 && side.jailCards === 0 && tiles.length === 0;
  return (
    <TradeHalf title={title} color={owner.color}>
      {nothing && <p className="deal__none">Nothing</p>}
      <ul className="deal__list">
        {side.cash > 0 && (
          <li className="deal__line">
            {look.icon("coins", "deal__coins")}
            <span className="deal__place">Cash</span>
            <strong className="deal__amount">{formatMoney(side.cash)}</strong>
          </li>
        )}
        {side.jailCards > 0 && (
          <li className="deal__line">
            {look.icon(BOARD.find((tile) => tile.type === "jail")!, "deal__coins")}
            <span className="deal__place">{side.jailCards === 1 ? "1 jail card" : `${side.jailCards} jail cards`}</span>
          </li>
        )}
        {tiles.map((tile) => (
          <li key={tile.tileIndex} className="deal__line">
            <TradeTileLine look={look} tileIndex={tile.tileIndex} mortgaged={tile.mortgaged} completes={false} />
          </li>
        ))}
      </ul>
      {children}
    </TradeHalf>
  );
}

/** What one player gives: cash, jail cards and tiles, as they stand now. */
function OfferColumn({ state, owner, side }: OfferColumnProps) {
  const tiles = offerTiles(state, owner.id, side);
  const setColors = useSetColors();
  const colorOf = ({ tileIndex }: { tileIndex: number }) => {
    const tile = BOARD[tileIndex];
    return tile?.type === "property" ? setColors[tile.group] : undefined;
  };
  const nothing = side.cash === 0 && side.jailCards === 0 && tiles.length === 0;
  const title = `${owner.name} gives`;
  return (
    <section className="trade__column" style={{ "--player-color": owner.color } as CSSProperties} aria-label={title}>
      <h3 className="trade__heading">
        <span className="trade__dot" aria-hidden />
        {title}
      </h3>
      {nothing && <p className="trade__none">Nothing</p>}
      {side.cash > 0 && <p className="offer__amount">{formatMoney(side.cash)}</p>}
      {side.jailCards > 0 && (
        <p className="offer__amount">
          {side.jailCards === 1 ? "1 jail card" : `${side.jailCards} jail cards`}
        </p>
      )}
      {tiles.length > 0 && (
        <ul className="trade__cards">
          {tiles.map((tile) => (
            <li key={tile.tileIndex}>
              <div
                className={`deed offer__deed ${tile.mortgaged ? "deed--mortgaged" : ""}`}
                style={tile.color ? ({ "--group-color": colorOf(tile) } as CSSProperties) : undefined}
              >
                <span className="deed__band" aria-hidden>
                  {tile.color ? null : <TileGlyph tile={BOARD[tile.tileIndex]!} />}
                </span>
                <span className="deed__name">{tile.name}</span>
                {tile.mortgaged && <span className="deed__mortgaged">Mortgaged</span>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
