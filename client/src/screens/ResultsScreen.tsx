import { wordsOf } from "@game/shared";
import { buildingsText } from "../dialogs/manageInfo.js";
import { formatMoney } from "../game/format.js";
import type { GamePlaying } from "../game/gamePlaying.js";
import { capital } from "../game/words.js";
import { GameLog } from "../panels/GameLog.js";
import { savesData } from "../loading/connection.js";
import { Confetti } from "../results/Confetti.js";
import { endedAtTurnLimit, endedByBotsAlone, holdings, moneyRows, placeRows } from "../results/resultsInfo.js";
import { WinGraph } from "../results/WinGraph.js";
import { PlayerToken } from "../board/PlayerToken.js";
import { BotMark } from "../game/BotMark.js";

const Dot = ({ color }: { color: string }) => <PlayerToken color={color} className="turn__dot" />;

/**
 * The full page shown when a game is over: the winner, everyone's place, what
 * the winner holds, the win chance graph and the whole game log.
 */
export function ResultsScreen({ game, onLookAtBoard }: { game: GamePlaying; onLookAtBoard: () => void }) {
  const { state, log, celebrate, playAgain, leaveGame } = game;
  const places = placeRows(state);
  const winner = places[0];
  if (!winner) return null;
  const [houses, hotels] = [capital(wordsOf(state).house.many), capital(wordsOf(state).hotel.many)];
  const won = holdings(state, winner.playerId);
  /** The robot mark after a computer player's name. */
  const mark = (playerId: string) => (state.players.find((p) => p.id === playerId)?.bot ? <BotMark /> : null);

  return (
    <main className="results">
      {celebrate && !savesData() && <Confetti />}
      <header className="results__head">
        <h1>
          <Dot color={winner.color} />
          {/* One part of the row, so a long name wraps with the words after it. */}
          <span>
            {winner.name}
            {mark(winner.playerId)} wins the game!
          </span>
        </h1>
        {endedByBotsAlone(state) && <p className="results__reason">Only computer players were left, so the richest wins.</p>}
        {endedAtTurnLimit(state) && (
          <p className="results__reason">The game reached its turn limit, so the richest player wins.</p>
        )}
        <div className="results__buttons">
          {playAgain && (
            <button type="button" className="roll-button results__again" onClick={playAgain}>
              Play again
            </button>
          )}
          <button type="button" className="results__button" onClick={leaveGame}>
            {playAgain ? "Change players" : "Leave the room"}
          </button>
          <button type="button" className="results__button" onClick={onLookAtBoard}>
            Look at the board
          </button>
        </div>
      </header>

      <section className="results__card" aria-labelledby="results-places">
        <h2 id="results-places">Places</h2>
        <ol className="results__places">
          {places.map((row) => (
            <li key={row.playerId} className={row.winner ? "results__place results__place--winner" : "results__place"}>
              <strong>{row.place}</strong>
              <Dot color={row.color} />
              {row.name}
              {mark(row.playerId)}
            </li>
          ))}
        </ol>
      </section>

      <section className="results__card" aria-labelledby="results-money">
        <h2 id="results-money">Money and property at the end</h2>
        <div className="results__scroll">
          {/* The roles are the elements' own, said again: a phone draws a row as a block (pages-phone.css), and some browsers then stop calling it a table. */}
          <table className="results__table" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader">Player</th>
                <th scope="col" role="columnheader">Cash</th>
                <th scope="col" role="columnheader">Properties</th>
                <th scope="col" role="columnheader">{houses}</th>
                <th scope="col" role="columnheader">{hotels}</th>
                <th scope="col" role="columnheader">Total value</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {moneyRows(state).map((row) => (
                <tr key={row.playerId} role="row">
                  <th scope="row" role="rowheader">
                    <Dot color={row.color} />
                    {row.name}
                    {mark(row.playerId)}
                  </th>
                  {row.held ? (
                    <>
                      <td role="cell" data-label="Cash">{formatMoney(row.held.cash)}</td>
                      <td role="cell" data-label="Properties">{row.held.tiles.length}</td>
                      <td role="cell" data-label={houses}>{row.held.houses}</td>
                      <td role="cell" data-label={hotels}>{row.held.hotels}</td>
                      <td role="cell" data-label="Total value">{row.winner ? <strong>{formatMoney(row.held.total)}</strong> : formatMoney(row.held.total)}</td>
                    </>
                  ) : (
                    <td role="cell" colSpan={5} className="results__out">
                      Bankrupt
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {won.tiles.length > 0 && (
          <ul className="results__tiles" aria-label={`${winner.name}’s properties`}>
            {won.tiles.map((tile) => (
              <li key={tile.index}>
                {tile.name}
                {tile.mortgaged ? " · mortgaged" : tile.buildings > 0 ? ` · ${buildingsText(tile.buildings, state)}` : ""}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="results__card" aria-labelledby="results-graph">
        <h2 id="results-graph">Estimated win chance</h2>
        <p className="results__note">
          An estimate from each player’s money, property and the rent they could expect. Dice can still surprise.
        </p>
        <WinGraph state={state} />
      </section>

      <section className="results__card results__log">
        <GameLog log={log} />
      </section>
    </main>
  );
}
