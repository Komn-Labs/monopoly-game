import { useEffect, useRef, useState, type FormEvent } from "react";
import { GameSetupError, MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, WORDS, type ThemeId } from "@game/shared";
import { Board } from "../board/Board.js";
import { PlayerToken, tokenNameFor } from "../board/PlayerToken.js";
import { useRoomySetup } from "../game/usePhoneLayout.js";
import { ThemePicker } from "./ThemePicker.js";
import { ColorPicker, pieceTitle } from "./ColorPicker.js";
import type { LocalGameSetup } from "../game/useLocalGame.js";
import { playerPicture } from "./lobbyArt.js";
import { usePicturesHere } from "../loading/heldPictures.js";
import { pictures, picturesOf } from "../loading/pictures.js";
import { useSheets } from "../loading/sheets.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { HOME, followLink } from "../route.js";
import { BotMark } from "../game/BotMark.js";
import { addBotRow, addRow, canBeBot, initialRows, removeRow, setRowKind, toNewPlayers, updateRow, type SetupRow } from "./setupRows.js";
import { GAME_NAME } from "../name.js";

interface SetupScreenProps {
  setup: LocalGameSetup;
  theme: ThemeId;
  onPickTheme: (theme: ThemeId) => void;
}

/** A player's figure in the row on a phone; nothing until its picture is here. */
function LineupFigure({ color }: { color: string }) {
  const picture = playerPicture(tokenNameFor(color));
  return usePicturesHere(picture) && <img className="setup__figure" src={picture} alt="" draggable={false} />;
}

/** Choose 2–6 players, each with a name and a colour, and a theme, then start a local game. */
export function SetupScreen({ setup, theme, onPickTheme }: SetupScreenProps) {
  const [rows, setRows] = useState(() => initialRows(setup.lastPlayers));
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  // Someone who left the page while the pictures came doesn't want the game any more.
  const here = useRef(false);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  const phone = useRoomySetup();
  // These players' pieces walk as soon as the game starts, if their pictures are here by then.
  useSheets(LOOKS[theme], rows.map((row) => row.color));
  // On a phone, the row whose pieces show (one at a time, so all the players fit on the screen).
  const [picking, setPicking] = useState<number | null>(null);
  const rowsBox = useRef<HTMLOListElement>(null);
  // The pieces just shown may be below the bottom of the players' box: bring them into view.
  useEffect(() => {
    if (picking !== null) rowsBox.current?.querySelector(".setup__colors")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [picking]);

  /** Change the rows from their latest value (two quick clicks both count). */
  const change = (update: (current: SetupRow[]) => SetupRow[]) => {
    setRows(update);
    setError(null);
  };

  const start = (event: FormEvent) => {
    event.preventDefault();
    if (rows.every((r) => r.bot)) {
      setError("A game needs at least one person to play it");
      return;
    }
    const begin = () => {
      try {
        setup.startGame(toNewPlayers(rows), theme);
      } catch (thrown) {
        // The engine's setup messages are written to be shown as they are.
        if (thrown instanceof GameSetupError) setError(thrown.message);
        else throw thrown;
      }
    };
    // These pieces' pictures are usually here by now (`useSheets`). If not, the game waits for them, not the board without them.
    const coming = pictures(picturesOf(LOOKS[theme], rows.map((row) => row.color)));
    if (!coming) return begin();
    setStarting(true);
    void coming.then(() => {
      if (!here.current) return;
      setStarting(false);
      begin();
    });
  };

  // On a phone the page is a screen of its own, not a form squeezed into the board's middle.
  const form = (
    <form className="setup" onSubmit={start}>
      <h1 className={phone ? "phone-top__title setup__title" : "board__title"}>{GAME_NAME}</h1>
      <h2 className="setup__heading">New game</h2>

      {/* Two groups, laid out only on a phone on its side (side by side); elsewhere their parts stand in one column. */}
      {/* Once Start is pressed they are settled: a name changed while the pictures come would be lost. */}
      <div className="setup__players" inert={starting}>
        <ol className="setup__rows" ref={rowsBox}>
          {rows.map((row, i) => {
            const piece = pieceTitle(LOOKS[theme], row.color);
            const open = !phone || picking === row.key;
            return (
              <li key={row.key} className="setup__row">
                {phone ? (
                  // A tap on the piece shows the others to choose from, under the name.
                  <button
                    type="button"
                    className="setup__piece"
                    aria-label={`Player ${i + 1} piece: ${piece}`}
                    aria-expanded={open}
                    onClick={() => setPicking(open ? null : row.key)}
                  >
                    <PlayerToken color={row.color} className="setup__token" />
                  </button>
                ) : (
                  <PlayerToken color={row.color} className="setup__token" />
                )}
                <button
                  type="button"
                  className={`setup__kind ${row.bot ? "setup__kind--bot" : ""}`}
                  aria-pressed={row.bot}
                  aria-label={row.bot ? `Player ${i + 1} is a computer player. Make them a person` : `Player ${i + 1} is a person. Make them a computer player`}
                  title={row.bot ? "Computer player (tap to make a person)" : canBeBot(rows, row.key) ? "Person (tap to make a computer player)" : "A game needs at least one person"}
                  disabled={!row.bot && !canBeBot(rows, row.key)}
                  onClick={() => change((rs) => setRowKind(rs, row.key, !row.bot, Math.random))}
                >
                  {row.bot ? <BotMark /> : <span className="setup__kind-person" aria-hidden>👤</span>}
                  <span className="setup__kind-text">{row.bot ? "Bot" : "Person"}</span>
                </button>
                <input
                  className="setup__name"
                  value={row.name}
                  maxLength={MAX_NAME_LENGTH}
                  aria-label={`Player ${i + 1} name`}
                  onChange={(e) => change((rs) => updateRow(rs, row.key, { name: e.target.value }))}
                />
                <button
                  type="button"
                  className="setup__remove"
                  aria-label={`Remove player ${i + 1}`}
                  title="Remove"
                  disabled={rows.length <= MIN_PLAYERS || (!row.bot && rows.filter((r) => !r.bot).length === 1)}
                  onClick={() => change((rs) => (rs.length > MIN_PLAYERS && (row.bot || rs.filter((r) => !r.bot).length > 1) ? removeRow(rs, row.key) : rs))}
                >
                  ✕
                </button>
                {open && (
                  <ColorPicker
                    label={`Player ${i + 1} colour`}
                    value={row.color}
                    taken={rows.map((r) => r.color)}
                    onPick={(color) => {
                      change((rs) => updateRow(rs, row.key, { color }));
                      if (phone) setPicking(null);
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>

        {rows.length < MAX_PLAYERS && (
          <div className="setup__adds">
            <button type="button" className="link-button setup__add" onClick={() => change((rs) => (rs.length < MAX_PLAYERS ? addRow(rs) : rs))}>
              + Add player
            </button>
            <button type="button" className="link-button setup__add setup__add-bot" onClick={() => change((rs) => (rs.length < MAX_PLAYERS ? addBotRow(rs, Math.random) : rs))}>
              + Add bot
            </button>
          </div>
        )}

        {phone && (
          // The players' figures on their stands, in the room the screen has left (none when it has none).
          <div className="setup__lineup" aria-hidden>
            {rows.map((row) => (
              <LineupFigure key={row.key} color={row.color} />
            ))}
          </div>
        )}
      </div>

      <div className="setup__finish">
        <ThemePicker value={theme} onPick={onPickTheme} />

        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <button type="submit" className="roll-button setup__start" disabled={starting}>
          {starting ? "Setting out the board…" : "Start game"}
        </button>
        {/* Opened inside the page, so it works with no internet too: the home page then says "You're offline". */}
        <a className="link-button setup__online" href={HOME} onClick={(event) => followLink(event, HOME)}>
          Play online with friends →
        </a>
      </div>
    </form>
  );

  if (phone) return <main className="app setup-phone">{form}</main>;
  return (
    <main className="app">
      <Board words={WORDS[theme]} players={[]}>{form}</Board>
    </main>
  );
}
