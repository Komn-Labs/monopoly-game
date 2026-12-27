import { useEffect, useRef, useState, type ReactNode } from "react";
import { BOARD, counted, getPlayer, wordsOf, type GameState, type Player, type TradeOffer, type TradeSide } from "@game/shared";
import { useLook } from "../themes/ThemeRoot.js";
import { formatMoney } from "../game/format.js";
import { actsAs, type Viewer } from "../game/viewer.js";
import { GROUP_NAMES } from "./manageInfo.js";
import { offerOutcome } from "./tradeInfo.js";
import { SetLine, TradeHalf, TradePlayer, TradeSwap, TradeTileLine, TradeWindow } from "./TradeWindow.js";
import { actsFor, answerProblem, offerTiles, type AnswerType } from "./offerInfo.js";
import type { Look } from "../themes/look.js";
import { useBackToClose } from "../game/useBackToClose.js";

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

  useBackToClose(close);
  const look = useLook();
  const from = getPlayer(state, offer.from);
  const to = getPlayer(state, offer.to);
  if (!from || !to) return null;

  const answers = actsAs(me, offer.to);
  const cancels = actsAs(me, offer.from);
  const problem = (type: AnswerType) => answerProblem(state, offer, type);
  const blocked = (type: AnswerType) => busy || problem(type) !== null;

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

interface OfferHalfProps {
  state: GameState;
  /** The player who hands these over. */
  owner: Player;
  side: TradeSide;
}

/** What one player gives: a line for each thing that changes hands, and the set it completes. */
function OfferHalf({ look, title, state, owner, side, children }: OfferHalfProps & { look: Look; title: string; children?: ReactNode }) {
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
            <span className="deal__place">{counted(side.jailCards, wordsOf(state).jailCard)}</span>
          </li>
        )}
        {tiles.map((tile) => (
          <li key={tile.tileIndex} className="deal__line">
            <TradeTileLine look={look} tileIndex={tile.tileIndex} name={tile.name} mortgaged={tile.mortgaged} completes={false} />
          </li>
        ))}
      </ul>
      {children}
    </TradeHalf>
  );
}

