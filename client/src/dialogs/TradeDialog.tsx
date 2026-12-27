import { useEffect, useState, type ReactNode } from "react";
import {
  BOARD,
  counted,
  tileName,
  wordsOf,
  type GameAction,
  type GameState,
  type Player,
  type PlayerId,
  type TradeOffer,
  type TradeSide,
} from "@game/shared";
import { PlayerPortrait } from "../board/PlayerToken.js";
import { useLook } from "../themes/ThemeRoot.js";
import { formatMoney } from "../game/format.js";
import { usePhoneLayout } from "../game/usePhoneLayout.js";
import { capital } from "../game/words.js";
import { useBackToClose } from "../game/useBackToClose.js";
import type { Look } from "../themes/look.js";
import { GROUP_NAMES } from "./manageInfo.js";
import { counterDraft, sameTrade } from "./offerInfo.js";
import { DealTabs, sideCount, type DealSide, SetLine, TradeHalf, TradePlayer, TradeSwap, TradeTileLine, TradeWindow, tileColor } from "./TradeWindow.js";
import {
  draftOutcome,
  isEmptyDraft,
  newDraft,
  offerAction,
  offerProblem,
  parseCash,
  toggleTile,
  tradePartnerList,
  tradeTileGroups,
  withCash,
  withJailCards,
  withPartner,
  wouldComplete,
  type TradeDraft,
} from "./tradeInfo.js";

interface TradeDialogProps {
  state: GameState;
  /** The one who makes the offer: the current player, or the player changing an offer made to them. */
  fromId: PlayerId;
  /** The player whose card's Trade button was clicked, or who sent the offer being changed. */
  initialPartnerId: PlayerId;
  /** The offer being changed: the builder starts filled with it and sends a counter-offer. */
  answering?: TradeOffer;
  /** False while another window is open on top, so Escape closes only that one. */
  escapeCloses?: boolean;
  /** Events are playing: Send waits. */
  busy: boolean;
  onSend: (action: GameAction) => void;
  onClose: () => void;
}

/** Quick amounts added to the cash box. */
const CASH_STEPS = [10, 50, 100];

/**
 * The trade builder: the player whose turn it is picks who to trade with (or,
 * changing an offer made to them, the other player is already set) and
 * puts together what they give and what they ask for, from their own tiles,
 * cash and jail cards on the left and the other player's on the right. The
 * screen only keeps the draft. Whether the offer can be sent is the engine's
 * answer every time it changes, and its reason shows under the columns.
 * Escape and Cancel close it; a click outside doesn't, so work isn't lost.
 */
export function TradeDialog({
  state,
  fromId,
  initialPartnerId,
  answering,
  escapeCloses = true,
  busy,
  onSend,
  onClose,
}: TradeDialogProps) {
  const [draft, setDraft] = useState<TradeDraft>(() => (answering ? counterDraft(answering) : newDraft(initialPartnerId)));
  // The Trade button that opened this, so closing can put the focus back there.
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const close = () => {
    onClose();
    opener?.focus?.();
  };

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
  // On a phone the two sides are two tabs (13.2).
  const phone = usePhoneLayout();
  const [tab, setTab] = useState<DealSide>("give");
  const from = state.players.find((p) => p.id === fromId);
  const to = state.players.find((p) => p.id === draft.to);
  const partners = tradePartnerList(state, fromId);
  if (!from || !to) return null;

  const problem = offerProblem(state, fromId, draft, answering?.id);
  const empty = isEmptyDraft(draft);
  // Sending back the very same trade would only be a roundabout way of accepting it.
  const unchanged = answering !== undefined && sameTrade(draft, counterDraft(answering));
  const canSend = !busy && problem === null && !unchanged;

  const send = () => canSend && onSend(offerAction(draft, answering?.id));

  const outcome = draftOutcome(state, fromId, draft, answering?.id);
  const note = problem ?? (unchanged ? "Change something to send it back" : null);
  const others = answering ? [] : partners.filter((p) => p.id !== to.id);
  return (
    <TradeWindow title={answering ? "Change the offer" : "Trade"} titleId="trade-title" onClose={close}>
      <div className="deal__players">
        <TradePlayer look={look} player={from} you cashAfter={outcome?.cash[from.id] ?? null} />
        <TradeSwap look={look} ring />
        <TradePlayer look={look} player={to} you={false} cashAfter={outcome?.cash[to.id] ?? null}>
          {others.length > 0 && (
            <div className="deal__others" role="group" aria-label="Trade with someone else">
              {others.map((player) => (
                <button
                  key={player.id}
                  type="button"
                  className="deal__other"
                  aria-label={`Trade with ${player.name}`}
                  title={`Trade with ${player.name}`}
                  onClick={() => setDraft(withPartner(draft, player.id))}
                >
                  <PlayerPortrait look={look} color={player.color} />
                </button>
              ))}
            </div>
          )}
        </TradePlayer>
      </div>

      {phone && <DealTabs active={tab} onPick={setTab} give={sideCount(draft.give)} get={sideCount(draft.get)} />}
      <div className={`deal__halves ${phone ? "deal__halves--tabs" : ""}`} data-tab={tab}>
        <BuilderHalf look={look} panel={phone ? "give" : undefined} title="You give" state={state} owner={from} receiver={to} side={draft.give} groups={tradeTileGroups(state, from.id, from.id, to.id)} onChange={(give) => setDraft({ ...draft, give })} />
        <BuilderHalf look={look} panel={phone ? "get" : undefined} title="You receive" state={state} owner={to} receiver={from} side={draft.get} groups={tradeTileGroups(state, to.id, from.id, to.id)} onChange={(get) => setDraft({ ...draft, get })} />
      </div>

      <div className="deal__sum" aria-live="polite">
        <SumSide look={look} state={state} title="You give" side={draft.give}>
          {outcome?.sets[to.id]?.map((group) => (
            <SetLine key={group} look={look}>
              Completes {to.name}’s {GROUP_NAMES[group].toLowerCase()} set
            </SetLine>
          ))}
        </SumSide>
        <TradeSwap look={look} />
        <SumSide look={look} state={state} title="You receive" side={draft.get}>
          {outcome?.sets[from.id]?.map((group) => (
            <SetLine key={group} look={look}>
              Completes your {GROUP_NAMES[group].toLowerCase()} set
            </SetLine>
          ))}
        </SumSide>
      </div>

      {/* Always there, so the window doesn't jump when there is something to say. */}
      <p className={`deal__note ${problem && !empty ? "deal__note--problem" : ""}`} role="note">
        {note}
      </p>

      <div className="deal__actions">
        <button type="button" className="deal__button" onClick={close}>
          {answering ? "Back" : "Cancel"}
        </button>
        <button type="button" className="deal__button deal__button--gold" disabled={!canSend} onClick={send}>
          {look.icon("send")} {answering ? "Send back" : "Send offer"}
        </button>
      </div>
    </TradeWindow>
  );
}

/** What one side of the draft comes to, in the box at the foot of the window. */
function SumSide({ look, state, title, side, children }: { look: Look; state: GameState; title: string; side: TradeSide; children?: ReactNode }) {
  const nothing = side.cash === 0 && side.jailCards === 0 && side.tiles.length === 0;
  return (
    <div className="deal__sum-side">
      <span className="deal__sum-title">{title}</span>
      <strong className="deal__sum-things">
        {nothing && "Nothing"}
        {side.tiles.map((index) => (
          <span key={index} className="deal__thing">
            <span className="deal__dot" style={{ background: tileColor(look, index) }} aria-hidden />
            {tileName(state, index)}
          </span>
        ))}
        {side.cash > 0 && <span className="deal__thing">{formatMoney(side.cash)}</span>}
        {side.jailCards > 0 && <span className="deal__thing">{counted(side.jailCards, wordsOf(state).jailCard)}</span>}
      </strong>
      {children}
    </div>
  );
}

interface BuilderHalfProps {
  /** On a phone: which tab this is the panel of. */
  panel?: DealSide;
  title: string;
  /** The player the cash, jail cards and tiles come from. */
  owner: Player;
  side: TradeSide;
  groups: ReturnType<typeof tradeTileGroups>;
  onChange: (side: TradeSide) => void;
  look: Look;
  state: GameState;
  /** Who gets what is picked here. */
  receiver: Player;
}

/** One side of the builder: cash, jail cards, and a line for each of the owner's tiles. */
function BuilderHalf({ look, panel, title, state, owner, receiver, side, groups, onChange }: BuilderHalfProps) {
  const { jailCard } = wordsOf(state);
  const cards = owner.jailCards.length;
  const cashId = `trade-cash-${owner.id}`;
  return (
    <TradeHalf title={title} color={owner.color} side={panel}>
      <div className="deal__money">
        {look.icon("coins", "deal__coins")}
        <label htmlFor={cashId}>Cash</label>
        <div className="deal__cash-box">
          <span aria-hidden>$</span>
          <input
            id={cashId}
            type="number"
            inputMode="numeric"
            min={0}
            max={Math.max(0, owner.cash)}
            step={1}
            value={side.cash === 0 ? "" : side.cash}
            placeholder="0"
            onChange={(event) => onChange(withCash(side, parseCash(event.target.value)))}
          />
          {side.cash > 0 && (
            <button type="button" className="deal__clear" aria-label="No cash" title="No cash" onClick={() => onChange(withCash(side, 0))}>
              ×
            </button>
          )}
        </div>
        {CASH_STEPS.map((step) => (
          <button key={step} type="button" className="deal__step" onClick={() => onChange(withCash(side, side.cash + step))}>
            +{step}
          </button>
        ))}
      </div>

      {cards > 0 && (
        <div className="deal__money">
          {look.icon(BOARD.find((tile) => tile.type === "jail")!, "deal__coins")}
          <span className="deal__cards">{capital(jailCard.many)}</span>
          <button type="button" className="deal__step" aria-label={`One fewer ${jailCard.one}`} disabled={side.jailCards === 0} onClick={() => onChange(withJailCards(side, side.jailCards - 1, cards))}>
            −
          </button>
          <strong aria-live="polite">
            {side.jailCards} of {cards}
          </strong>
          <button type="button" className="deal__step" aria-label={`One more ${jailCard.one}`} disabled={side.jailCards >= cards} onClick={() => onChange(withJailCards(side, side.jailCards + 1, cards))}>
            +
          </button>
        </div>
      )}

      {groups.length === 0 ? (
        <p className="deal__none">No properties</p>
      ) : (
        <ul className="deal__list">
          {groups.flatMap((group) =>
            group.rows.map((row) => {
              const picked = side.tiles.includes(row.tileIndex);
              const locked = row.locked !== null && !picked;
              const completes = wouldComplete(state, receiver.id, row.tileIndex);
              const label = [row.name, row.mortgaged && "mortgaged", completes && `completes ${receiver.name}’s set`, row.locked].filter(Boolean).join(", ");
              return (
                <li key={row.tileIndex}>
                  <button
                    type="button"
                    className={["deal__line", picked && "deal__line--picked", locked && "deal__line--locked"].filter(Boolean).join(" ")}
                    aria-pressed={picked}
                    // Not `disabled`, so pointing at it still says why.
                    aria-disabled={locked}
                    aria-label={label}
                    title={label}
                    onClick={() => {
                      if (!locked) onChange(toggleTile(side, row.tileIndex));
                    }}
                  >
                    <TradeTileLine look={look} tileIndex={row.tileIndex} name={row.name} mortgaged={row.mortgaged} completes={completes}>
                      {locked ? look.icon("lock", "deal__lock") : <span className="deal__tick" aria-hidden />}
                    </TradeTileLine>
                  </button>
                </li>
              );
            }),
          )}
        </ul>
      )}
    </TradeHalf>
  );
}

