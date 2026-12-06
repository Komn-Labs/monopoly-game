import type { LogEntry } from "../game/log.js";

/**
 * Everything that happened, newest first: each turn starts with a heading,
 * then its events with a dot in the colour of the player they are about.
 */
export function GameLog({ log }: { log: LogEntry[] }) {
  return (
    <section className="game-log" aria-labelledby="game-log-title">
      <h2 className="game-log__title" id="game-log-title">
        Game log
      </h2>
      <ol className="game-log__entries" role="log">
        {log.map((entry) =>
          entry.turn !== undefined ? (
            <li key={entry.id} className="game-log__turn">
              <span className="game-log__dot" style={{ background: entry.color }} aria-hidden />
              <span>
                Turn {entry.turn} · {entry.text}
              </span>
            </li>
          ) : (
            <li key={entry.id} className="game-log__entry">
              <span className="game-log__dot" style={{ background: entry.color }} aria-hidden />
              <span>{entry.text}</span>
            </li>
          ),
        )}
      </ol>
    </section>
  );
}
