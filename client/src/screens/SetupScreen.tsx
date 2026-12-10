import { useState, type FormEvent } from "react";
import { GameSetupError, MAX_NAME_LENGTH, MAX_PLAYERS, MIN_PLAYERS, PLAYER_COLORS } from "@game/shared";
import { Board } from "../board/Board.js";
import { PlayerToken } from "../board/PlayerToken.js";
import type { LocalGameSetup } from "../game/useLocalGame.js";
import { addRow, initialRows, removeRow, toNewPlayers, updateRow, type SetupRow } from "./setupRows.js";

/** Choose 2–6 players, each with a name and a colour, then start a local game. */
export function SetupScreen({ setup }: { setup: LocalGameSetup }) {
  const [rows, setRows] = useState(() => initialRows(setup.lastPlayers));
  const [error, setError] = useState<string | null>(null);

  /** Change the rows from their latest value (two quick clicks both count). */
  const change = (update: (current: SetupRow[]) => SetupRow[]) => {
    setRows(update);
    setError(null);
  };

  const start = (event: FormEvent) => {
    event.preventDefault();
    try {
      setup.startGame(toNewPlayers(rows));
    } catch (thrown) {
      // The engine's setup messages are written to be shown as they are.
      if (thrown instanceof GameSetupError) setError(thrown.message);
      else throw thrown;
    }
  };

  return (
    <main className="app">
      <Board players={[]}>
        <form className="setup" onSubmit={start}>
          <h1 className="board__title">Board Game</h1>
          <h2 className="setup__heading">New game</h2>

          <ol className="setup__rows">
            {rows.map((row, i) => (
              <li key={row.key} className="setup__row">
                <PlayerToken color={row.color} className="setup__token" />
                <input
                  className="setup__name"
                  value={row.name}
                  maxLength={MAX_NAME_LENGTH}
                  aria-label={`Player ${i + 1} name`}
                  onChange={(e) => change((rs) => updateRow(rs, row.key, { name: e.target.value }))}
                />
                <div className="setup__colors" role="radiogroup" aria-label={`Player ${i + 1} colour`}>
                  {PLAYER_COLORS.map((color) => {
                    const selected = row.color === color.value;
                    const taken = !selected && rows.some((r) => r.color === color.value);
                    return (
                      <button
                        key={color.value}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={taken ? `${color.name} (taken)` : color.name}
                        title={taken ? `${color.name} (taken)` : color.name}
                        disabled={taken}
                        className={`swatch ${selected ? "swatch--selected" : ""}`}
                        style={{ background: color.value }}
                        onClick={() => change((rs) => updateRow(rs, row.key, { color: color.value }))}
                      />
                    );
                  })}
                </div>
                <button
                  type="button"
                  className="setup__remove"
                  aria-label={`Remove player ${i + 1}`}
                  title="Remove"
                  disabled={rows.length <= MIN_PLAYERS}
                  onClick={() => change((rs) => (rs.length > MIN_PLAYERS ? removeRow(rs, row.key) : rs))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ol>

          {rows.length < MAX_PLAYERS && (
            <button type="button" className="link-button setup__add" onClick={() => change((rs) => (rs.length < MAX_PLAYERS ? addRow(rs) : rs))}>
              + Add player
            </button>
          )}

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="roll-button setup__start">
            Start game
          </button>
          <a className="link-button" href="?online">
            Play online with friends →
          </a>
        </form>
      </Board>
    </main>
  );
}
