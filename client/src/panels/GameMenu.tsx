import { useState, type ReactNode } from "react";
import { getCurrentPlayer, type GameState } from "@game/shared";
import type { Asked } from "../game/questions.js";
import { wayOut } from "../game/turnText.js";
import type { Viewer } from "../game/viewer.js";
import { HOME, goTo } from "../route.js";

interface GameMenuProps {
  /** The engine's state (the truth). */
  state: GameState;
  /** What the players see now. */
  view: GameState;
  me: Viewer;
  busy: boolean;
  watching?: boolean;
  /** The game's name over the buttons; left out where it stands somewhere else. */
  title?: string;
  /** The seed that replays a game on one screen. */
  seed?: string | null;
  sound: boolean;
  onSound: () => void;
  /** Something that can't be taken back was pressed: ask first (dialogs/QuestionDialog.tsx). */
  onAsk: (asked: Asked) => void;
  /** Bankruptcy was pressed while a debt holds it back: draw the player's eye to the money. */
  onBlocked: () => void;
  onLeave: () => void;
  /** Online: the switch for notifications (app/Notify.tsx). */
  notify?: ReactNode;
  /** Online, where the chat has no place of its own: the button that opens it. */
  chat?: ReactNode;
}

/**
 * Over the players: the sound, and the way out of the game. That is Declare
 * bankruptcy while the player is in it (faded when it isn't allowed, and a
 * press says why), and Leave game only after it. On one screen there is a new
 * game to start too, and the home page, where the game waits: installed on an
 * iPhone there is no other way back (13.8). What would lose a game or a seat is asked about first.
 */
export function GameMenu({ state, view, me, busy, watching, title, seed, sound, onSound, onAsk, onBlocked, onLeave, notify, chat }: GameMenuProps) {
  const way = wayOut(state, view, me, { busy, watching });
  // The state in which bankruptcy was asked for too early, to say why until something changes.
  const [askedAt, setAskedAt] = useState<GameState | null>(null);
  const blocked = way?.kind === "bankruptcy" ? way.blocked : null;
  const player = getCurrentPlayer(state);

  const newGame = me === null && (
    <button
      type="button"
      className="link-button"
      title={seed ? `Seed ${seed}: add ?seed=… to the address to replay this game` : undefined}
      onClick={() => (view.status === "finished" ? onLeave() : onAsk({ about: "newGame" }))}
    >
      New game
    </button>
  );

  return (
    <header className="game-menu">
      {title && (
        <div className="game-menu__head">
          <h1 className="game-menu__title">{title}</h1>
          {newGame}
        </div>
      )}
      <div className="game-menu__buttons">
        <button type="button" className="link-button" aria-pressed={sound} onClick={onSound}>
          {sound ? "🔊 Sound on" : "🔇 Sound off"}
        </button>
        {chat}
        {notify}
        {!title && newGame}
        {me === null && (
          <button type="button" className="link-button" onClick={() => goTo(HOME)}>
            Home page
          </button>
        )}
        {way?.kind === "leave" && (
          <button type="button" className="link-button game-menu__out" onClick={() => (watching || view.status === "finished" ? onLeave() : onAsk({ about: "leave" }))}>
            {way.label}
          </button>
        )}
        {way?.kind === "bankruptcy" && (
          <button
            type="button"
            className={`link-button game-menu__out bankrupt-link ${blocked ? "bankrupt-link--blocked" : ""}`}
            aria-disabled={blocked !== null}
            // It says why itself, under the menu: no second tip (TapTips.tsx).
            data-says-why
            title={blocked ?? "Give up and leave the game"}
            onClick={() => {
              if (blocked) {
                setAskedAt(state);
                if (way.owing) onBlocked();
              } else onAsk({ about: "bankruptcy", playerId: player.id });
            }}
          >
            Declare bankruptcy
          </button>
        )}
      </div>
      {blocked && askedAt === state && (
        <p className="game-menu__why" role="alert">
          {blocked}
        </p>
      )}
    </header>
  );
}
