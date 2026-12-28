/** The admin page's Live: how many are here now, and every open room with its players. */
import type { ReactNode } from "react";
import type { LiveAnswer, LivePlayer, LiveRoom, StatsState } from "../../../server/src/adminApi.js";
import { formatMoney } from "../game/format.js";
import { countryFlag, countryName } from "./countries.js";
import { followLink } from "../route.js";
import { many } from "./numbers.js";
import { roomPathOf } from "./pages.js";
import { Figure } from "./parts.js";

/** "3 min", "2 h 5 min"; under a minute "just now". */
export function lasted(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "just now";
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const OUT = { bankrupt: "went bankrupt", left: "left the game", disconnected: "lost the connection", idle: "didn’t play in time", kicked: "voted out" } as const;

/** What a player is and does, in a few words: "Host, away, in jail". */
export function playerWords({ bot, host, here, playing }: LivePlayer): string {
  const role = bot ? "Bot" : host ? "Host" : "Player";
  if (playing?.out) return `${role}, ${OUT[playing.out]}${here ? ", still watching" : ""}`;
  return [role, !bot && (here ? "connected" : "away"), playing?.won && "won the game", playing?.turn && "their turn", playing?.inJail && "in jail"].filter(Boolean).join(", ");
}

/** What the four numbers at the top count. */
export function countsOf({ rooms }: LiveAnswer) {
  return {
    games: rooms.filter(({ game }) => game && !game.finished).length,
    waiting: rooms.filter(({ game }) => !game).length,
    people: rooms.flatMap(({ players }) => players).filter(({ here }) => here).length,
  };
}

/** What the page says of the stats database; `bad`: numbers are being lost. */
export const STATS_WORDS: Record<StatsState, { words: string; bad?: true }> = {
  none: { words: "No stats database: nothing is counted." },
  unknown: { words: "Stats database: asking it…" },
  working: { words: "Stats database: working." },
  failing: { words: "The stats database doesn’t work: numbers are being lost. Games are not touched.", bad: true },
  full: { words: "The stats database had its allowance for today: nothing more is counted until 00:00 UTC. Games are not touched.", bad: true },
};

export function LivePage({ live }: { live: LiveAnswer }) {
  const { games, waiting, people } = countsOf(live);
  const { rooms, connections, maxRooms, now } = live;
  return (
    <>
      <div className="admin__numbers">
        <Figure icon="live" name="Games now" value={games}>Being played right now</Figure>
        <Figure icon="people" name="People in rooms" value={people}>{`${many(connections, "page")} connected in all`}</Figure>
        <Figure icon="clock" name="Rooms waiting" value={waiting}>Not started yet</Figure>
        <Figure icon="rooms" name="Open rooms" value={rooms.length}>{`Room for ${maxRooms}`}</Figure>
      </div>
      {rooms.length === 0 ? (
        <p className="admin__card admin__none">No rooms are open right now. This page looks again every few seconds.</p>
      ) : (
        <div className="admin__rooms">
          {rooms.map((room) => (
            <RoomCard key={room.code} room={room} now={now} />
          ))}
        </div>
      )}
      <p className={STATS_WORDS[live.stats].bad ? "admin__foot admin__problem" : "admin__foot"}>{STATS_WORDS[live.stats].words}</p>
    </>
  );
}

/** `opened`: on its own page, which names the room already. */
export function RoomCard({ room, now, opened = false }: { room: LiveRoom; now: number; opened?: boolean }) {
  const { code, visibility, maxPlayers, openedAt, game, players } = room;
  const since = game ? game.beganAt : openedAt;
  const stage = !game ? "Waiting" : game.finished ? "Finished" : "Playing";
  return (
    <section className="admin__card admin__room" aria-label={`Room ${code}`}>
      <h2>
        {opened ? "Players" : code}
        <Tag on={stage === "Playing"}>{game ? `${stage}, round ${game.round}` : stage}</Tag>
        <Tag>{visibility === "public" ? "Public" : "Private"}</Tag>
        {/* Not known for a game that a browser brought back after a restart, or a room from before this was saved. */}
        <Tag>{since === null ? "Start not known" : game ? `Began ${ago(now - since)}` : `Opened ${ago(now - since)}`}</Tag>
      </h2>
      {!game && <p>{`${players.length} of ${maxPlayers} seats taken`}</p>}
      <table>
        <thead>
          <tr>
            <th>Player</th>
            {game && <th>Money</th>}
            {game && <th>Worth</th>}
          </tr>
        </thead>
        <tbody>
          {players.map((player) => (
            <tr key={player.id} className={player.playing?.out ? "admin__out" : undefined}>
              <td>
                <div className="admin__player">
                  <i style={{ background: player.color }} aria-hidden>
                    {[...player.name][0]}
                  </i>
                  <div>
                    <strong>{player.name}</strong>
                    {player.country !== null && (
                      <small>
                        <span aria-hidden>{countryFlag(player.country)}</span> {countryName(player.country)}
                      </small>
                    )}
                    <small>{playerWords(player)}</small>
                  </div>
                </div>
              </td>
              {player.playing && <td>{player.playing.out ? "" : formatMoney(player.playing.money)}</td>}
              {player.playing && <td className="admin__worth">{player.playing.out ? "" : formatMoney(player.playing.worth)}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {game && !opened && (
        <a className="admin__link" href={roomPathOf(code)} aria-label={`Open the game in room ${code}`} onClick={(event) => followLink(event, roomPathOf(code))}>
          Open
        </a>
      )}
    </section>
  );
}

export const ago = (ms: number) => (lasted(ms) === "just now" ? "just now" : `${lasted(ms)} ago`);

export const Tag = ({ on = false, children }: { on?: boolean; children: ReactNode }) => <span className={on ? "admin__tag admin__tag--on" : "admin__tag"}>{children}</span>;
