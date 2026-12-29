/**
 * The parts of the two trade windows (the owner's
 * picture, 20 December 2026): the one that builds an offer (TradeDialog) and
 * the one that answers it (OfferDialog). Two sides next to each other, always
 * "You give" and "You receive" for the player using it. Only drawing: what is
 * allowed and what a trade leads to is in tradeInfo.ts, from the engine.
 */
import type { CSSProperties, ReactNode, Ref } from "react";
import { BOARD, formatMoney, isOwnable, type Player, type Themed } from "@game/shared";
import { PlayerPortrait } from "../board/PlayerToken.js";
import type { Look } from "../themes/look.js";
import { CardClose } from "./CardCorner.js";

interface TradeWindowProps {
  title: string;
  titleId: string;
  onClose: () => void;
  box?: Ref<HTMLDivElement>;
  children: ReactNode;
}

/** The window itself: over the board, with its title between two gold lines and Close at the top right. */
export function TradeWindow({ title, titleId, onClose, box, children }: TradeWindowProps) {
  return (
    <div className="dialog-backdrop deal-backdrop">
      <div className="dialog deal" role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1} ref={box}>
        <h2 className="deal__title" id={titleId}>
          {title}
        </h2>
        <CardClose onClose={onClose} focus={false} />
        {children}
      </div>
    </div>
  );
}

interface TradePlayerProps {
  look: Look;
  /** Whose money sign this is. */
  game: Themed;
  player: Player;
  you: boolean;
  /** Their cash once the trade is made; null when it can't be made as it is. */
  cashAfter: number | null;
  /** Beside their name: the other players to trade with. */
  children?: ReactNode;
}

/** One of the two players: portrait, name and cash, and what is left after the trade. */
export function TradePlayer({ look, game, player, you, cashAfter, children }: TradePlayerProps) {
  return (
    <div className="deal__player">
      <PlayerPortrait look={look} color={player.color} />
      <div className="deal__who">
        <strong className="deal__name">
          {player.name}
          {/* On a phone there is no room for it: the window says whose sides they are. */}
          {you && <span className="deal__you"> (You)</span>}
        </strong>
        <span className="deal__cash-now">
          {formatMoney(player.cash, game)}{" "}
          {cashAfter === null || cashAfter === player.cash ? (
            "available"
          ) : (
            <>
              → <b className={cashAfter > player.cash ? "deal__more" : "deal__less"}>{formatMoney(cashAfter, game)}</b> after
            </>
          )}
        </span>
      </div>
      {children}
    </div>
  );
}

/** The two arrows between the sides. */
export const TradeSwap = ({ look, ring = false }: { look: Look; ring?: boolean }) => (
  <span className={`deal__swap ${ring ? "deal__swap--ring" : ""}`} aria-hidden>
    {look.icon("swap")}
  </span>
);

/** The colour on a tile's line: its set's, or one for all stations and one for both utilities. */
export function tileColor(look: Look, tileIndex: number): string {
  const tile = BOARD[tileIndex]!;
  if (tile.type === "property") return look.sets[tile.group];
  return look.kinds[tile.type === "station" ? "station" : "utility"];
}

interface TradeTileLineProps {
  look: Look;
  /** Whose money sign this is. */
  game: Themed;
  tileIndex: number;
  /** The tile's name in this game. */
  name: string;
  mortgaged: boolean;
  /** It would give the player who gets it a whole colour set. */
  completes: boolean;
  /** At the end of the line: the tick, or nothing. */
  children?: ReactNode;
}

/** What is on a tile's line: its colour, its icon, its name and its price. */
export function TradeTileLine({ look, game, tileIndex, name, mortgaged, completes, children }: TradeTileLineProps) {
  const tile = BOARD[tileIndex]!;
  return (
    <>
      <span className="deal__bar" style={{ background: tileColor(look, tileIndex) }} aria-hidden />
      {look.icon(tile, "deal__icon")}
      <span className="deal__place">{name}</span>
      {completes && <span className="deal__star">{look.icon("star")}</span>}
      {mortgaged ? <span className="deal__mortgaged">Mortgaged</span> : isOwnable(tile) && <span className="deal__price">{formatMoney(tile.price, game)}</span>}
      {children}
    </>
  );
}

/** One side of the trade, under its green heading. */
export function TradeHalf({ title, color, side, children }: { title: string; color: string; side?: DealSide; children: ReactNode }) {
  // With tabs (on a phone) the half is the tab's panel, named by it.
  const panel = side ? ({ role: "tabpanel", id: `deal-panel-${side}`, "aria-labelledby": `deal-tab-${side}` } as const) : { "aria-label": title };
  return (
    <section className="deal__half" {...panel} style={{ "--player-color": color } as CSSProperties}>
      <h3 className="deal__band">{title}</h3>
      {children}
    </section>
  );
}

/** "★ Completes your orange set". */
export function SetLine({ look, children }: { look: Look; children: ReactNode }) {
  return (
    <span className="deal__set">
      {look.icon("star")} {children}
    </span>
  );
}

export type DealSide = "give" | "get";

/** How many things one side of a trade holds (cash counts as one), for the tab that shows it. */
export const sideCount = (side: { cash: number; tiles: readonly number[]; jailCards: number }): number =>
  side.tiles.length + (side.cash > 0 ? 1 : 0) + (side.jailCards > 0 ? 1 : 0);

/**
 * On a phone the two sides of a trade are two tabs, "You give" and "You receive", with how many things
 * each holds (13.2): one column that fits the screen instead of two that don't.
 */
export function DealTabs({ active, onPick, give, get }: { active: DealSide; onPick: (side: DealSide) => void; give: number; get: number }) {
  const tab = (side: DealSide, title: string, count: number) => (
    <button
      type="button"
      role="tab"
      id={`deal-tab-${side}`}
      aria-selected={active === side}
      aria-controls={`deal-panel-${side}`}
      // One tab stop, and the arrow keys move between the two, as tabs do.
      tabIndex={active === side ? 0 : -1}
      className="deal__tab"
      onClick={() => onPick(side)}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          const other: DealSide = side === "give" ? "get" : "give";
          onPick(other);
          document.getElementById(`deal-tab-${other}`)?.focus();
        }
      }}
    >
      {title}
      {count > 0 && (
        <span className="deal__count" aria-label={`${count} ${count === 1 ? "thing" : "things"}`}>
          {count}
        </span>
      )}
    </button>
  );
  return (
    <div className="deal__tabs" role="tablist" aria-label="Which side of the trade">
      {tab("give", "You give", give)}
      {tab("get", "You receive", get)}
    </div>
  );
}
