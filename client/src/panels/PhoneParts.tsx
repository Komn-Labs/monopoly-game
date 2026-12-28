import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import type { GameState, PlayerId } from "@game/shared";
import { PlayerPortrait } from "../board/PlayerToken.js";
import { BotMark } from "../game/BotMark.js";
import { formatMoney } from "../game/format.js";
import type { KickView } from "../game/gamePlaying.js";
import type { LogEntry } from "../game/log.js";
import type { Viewer } from "../game/viewer.js";
import { useLook } from "../themes/ThemeRoot.js";
import { balance } from "./playerSummary.js";
import { useBackToClose } from "../game/useBackToClose.js";

/*
 * The parts of the game screen on a phone (8.4), after the owner's pictures:
 * the players along the top, the latest news under the board, a bar of big
 * buttons at the foot, and sheets that slide up over the screen instead of
 * panels beside the board. Always in Model city.
 */

/** Everyone in turn order: portrait, name and money. Whose turn it is glows; a tap opens their properties. */
export function PlayerRow({ view, me, onOpen }: { view: GameState; me: Viewer; onOpen: (playerId: PlayerId) => void }) {
  const look = useLook();
  const currentId = view.players[view.currentPlayerIndex]?.id;
  // With more players than fit, the row slides to the one whose turn it is.
  const row = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = row.current;
    const card = list?.querySelector<HTMLElement>(".phone-player--current");
    if (!list || !card || list.scrollWidth <= list.clientWidth) return;
    // (Measured from the row, not from the page: the card's offset parent isn't the row.)
    const fromRow = card.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;
    list.scrollTo({ left: fromRow - (list.clientWidth - card.offsetWidth) / 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [currentId]);
  return (
    <ol ref={row} className="phone-players" aria-label="Players">
      {view.players.map((player) => {
        const money = balance(view, player);
        const current = player.id === currentId;
        const classes = ["phone-player", current && "phone-player--current", player.bankrupt && "phone-player--bankrupt"];
        const name = me === player.id ? "You" : player.name;
        return (
          <li key={player.id} className={classes.filter(Boolean).join(" ")} style={{ "--player-color": player.color } as CSSProperties} aria-current={current ? "step" : undefined}>
            <button type="button" className="phone-player__button" aria-label={`${name}${player.bot ? " (computer player)" : ""}: ${formatMoney(money)}. Show their properties`} onClick={() => onOpen(player.id)}>
              <PlayerPortrait look={look} color={player.color} />
              <span className="phone-player__name">
                {player.bot && <BotMark />}
                <span className="phone-player__text">{name}</span>
              </span>
              <span className={`phone-player__cash ${money < 0 ? "phone-player__cash--negative" : ""}`}>{formatMoney(money)}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** The newest line of the game log, under the board: what just happened, by whom. Whose turn it is stands on the board, so not that. */
export function NewsLine({ log, view }: { log: LogEntry[]; view: GameState }) {
  const look = useLook();
  const latest = log.find((entry) => entry.turn === undefined);
  const player = latest && view.players.find((p) => p.color === latest.color);
  return (
    <div className="phone-news" aria-hidden>
      <Skyline />
      {latest && (
        <p key={latest.id} className="phone-news__line">
          {player && <PlayerPortrait look={look} color={player.color} />}
          <span className="phone-news__text">{latest.text}</span>
        </p>
      )}
    </div>
  );
}

/** The harbour town in gold lines along the foot of the news: tower, palms, lamps, the bridge and its boat, the lighthouse. */
function Skyline() {
  return (
    <svg className="phone-news__town" viewBox="0 0 360 70" preserveAspectRatio="xMidYMax meet">
      <path d="M0 64H360M38 64V32H56V64M42 32V22H52V32M47 22V13M44 44h3M47 54h3M74 64V40m0 0q-9-3-15 3m15-3q9-3 15 3m-15-3q-3-8-9-10m9 10q3-8 9-10" />
      <path d="M104 64V48m-3 0h6m27 16V48m-3 0h6M226 64V48m-3 0h6m27 16V48m-3 0h6" />
      <path d="M112 64Q180 22 248 64M112 55Q180 14 248 55M146 44v10m34-17v17m34-10v10" />
      <path d="M170 61h20l-4 4h-12zM180 59V45l9 12z" />
      <path d="M286 64l4-34h8l4 34M288 30v-5h12v5M294 25v-4M290 44h8" />
      <path d="M312 64V47l8-8 8 8v17m4 0V43h20v21M336 51h4m4 0h4" />
    </svg>
  );
}

/** The open vote to kick a player who doesn't play (the players' cards say it on a computer), and the button to vote. `name`: null for this screen's own player. */
export function KickWords({ kick, name }: { kick: KickView; name: string | null }) {
  return (
    <>
      <p role={name === null ? "alert" : "status"}>
        {name === null ? "The others can vote to kick you: play to stop it" : `${name} hasn’t played for a while`} · {kick.votes} of {kick.needed} agree
      </p>
      {kick.canVote && (
        <button type="button" className="phone-tool" onClick={kick.vote} aria-label={`Kick ${name}`}>
          Kick
        </button>
      )}
      {kick.voted && <span>You voted</span>}
    </>
  );
}

/**
 * A sheet that slides up from the foot of the screen. A tap outside it, a
 * swipe down on its top or Escape closes it; what is in it scrolls, the
 * screen behind it never does. `foot` stays in sight under that.
 */
export function Sheet({ title, onClose, children, foot, wide = false }: { title: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ startY: number; y: number } | null>(null);
  // The phone's Back button closes it (13.2), and Escape.
  useBackToClose(onClose);
  // What opened it: it gets the focus back.
  const [opener] = useState(() => (typeof document === "undefined" ? null : (document.activeElement as HTMLElement | null)));
  // The focus comes in once, as it opens: the page is drawn again with every move and message, and a box in the sheet
  // that is being typed in must keep it (and the phone its keyboard).
  useLayoutEffect(() => {
    const backdrop = box.current?.parentElement;
    if (!backdrop) return;
    box.current!.focus({ preventScroll: true });
    // Tab, and a screen reader, stay in the sheet: the page behind it can't be reached.
    const behind = [...(backdrop.parentElement?.children ?? [])].filter((el): el is HTMLElement => el instanceof HTMLElement && el !== backdrop && !el.inert);
    for (const el of behind) el.inert = true;
    return () => {
      for (const el of behind) el.inert = false;
      // Unless the focus went to something else, as to a window opened from the sheet.
      if (backdrop.contains(document.activeElement) || document.activeElement === document.body) opener?.focus({ preventScroll: true });
    };
  }, [opener]);

  const down = (event: PointerEvent) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ startY: event.clientY, y: 0 });
  };
  const move = (event: PointerEvent) => drag && setDrag({ ...drag, y: Math.max(0, event.clientY - drag.startY) });
  const up = () => {
    if (drag && drag.y > 70) onClose();
    setDrag(null);
  };

  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div
        ref={box}
        className={`sheet ${wide ? "sheet--wide" : ""} ${drag ? "sheet--dragging" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label={typeof title === "string" ? title : undefined}
        tabIndex={-1}
        style={drag ? { transform: `translateY(${drag.y}px)` } : undefined}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet__top" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)}>
          <span className="sheet__handle" aria-hidden />
          <h2 className="sheet__title">{title}</h2>
          <button type="button" className="sheet__close" aria-label="Close" onClick={onClose} onPointerDown={(event) => event.stopPropagation()}>
            <PhoneIcon name="close" />
          </button>
        </div>
        <div className="sheet__body">{children}</div>
        {foot && <div className="sheet__foot">{foot}</div>}
      </div>
    </div>
  );
}

export type PhoneIconName = "properties" | "trade" | "history" | "chat" | "menu" | "close" | "tap";

const PATHS: Record<PhoneIconName, ReactNode> = {
  properties: <path d="M3.5 11 12 4l8.5 7M6 9.5V20h4.5v-5.5h3V20H18V9.5" />,
  trade: <path d="M4 8.5h14l-3.5-3.5M20 15.5H6l3.5 3.5" />,
  history: (
    <>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 3h6v3H9zM8.5 10.5h.1M11.5 10.5h4M8.5 14h.1M11.5 14h4M8.5 17.5h.1M11.5 17.5h4" />
    </>
  ),
  chat: <path d="M5 4h14a2.5 2.5 0 0 1 2.5 2.5v8A2.5 2.5 0 0 1 19 17h-7l-5 4v-4H5a2.5 2.5 0 0 1-2.5-2.5v-8A2.5 2.5 0 0 1 5 4ZM8 10.5h.1M12 10.5h.1M16 10.5h.1" />,
  menu: <path d="M4.5 7h15M4.5 12h15M4.5 17h15" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  tap: (
    <path d="M10 13.5V5.8a1.6 1.6 0 0 1 3.2 0v5.7l4.4.9a2 2 0 0 1 1.6 2.3l-.8 4.6a2.5 2.5 0 0 1-2.5 2.2h-4.2a2.5 2.5 0 0 1-2-1l-3.4-4.6a1.5 1.5 0 0 1 2.2-2l1.5 1.4M6.5 3.5l1.2 1.2M11.6 1.5v1.7M16.7 3.5l-1.2 1.2" />
  ),
};

/** The phone's line icons, in the colour of the text around them. */
export function PhoneIcon({ name }: { name: PhoneIconName }) {
  return (
    <svg className="phone-icon" viewBox="0 0 24 24" aria-hidden>
      {PATHS[name]}
    </svg>
  );
}
