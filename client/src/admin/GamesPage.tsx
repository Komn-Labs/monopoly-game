/** The admin page's Games: how many, how rooms become one, what happens in them, and how they end. */
import type { ReactNode } from "react";
import { PLAYER_COLORS } from "@game/shared";
import { LENGTHS, ROUNDS, WAITS } from "../../../server/src/adminApi.js";
import type { Counts, GamesAnswer, LatestGame } from "../../../server/src/adminApi.js";
import { TOKENS } from "../board/PlayerToken.js";
import { SWITCHES } from "../screens/RoomSettings.js";
import { Heat, TimeChart } from "./Charts.js";
import { useHistory, type Asker } from "./live.js";
import { CHOICES, askedFor, isNarrowed, offsetHere, zoneName, type Narrowed } from "./narrowed.js";
import { lengthWords, many, percent, spansOf, total, words } from "./numbers.js";
import { Bars, Card, Change, Facts, Table, parts, type Bar } from "./parts.js";
import { NO_GAMES, Shown, againstOf, sinceWords } from "./Period.js";

export interface GamesPageProps {
  asker: Asker;
  days: number;
  narrowed: Narrowed;
  onNarrow: (narrowed: Narrowed) => void;
}

export const GamesPage = (props: GamesPageProps) => <OfGames {...props}>{(answer, offset) => <Games answer={answer} days={props.days} narrowed={isNarrowed(props.narrowed)} offset={offset} />}</OfGames>;

/** What Games and Fair play share: the choice of games, and the numbers of those. */
export function OfGames({ asker, days, narrowed, onNarrow, children }: GamesPageProps & { children: (answer: GamesAnswer, offset: number) => ReactNode }) {
  const offset = offsetHere();
  const history = useHistory<GamesAnswer>(asker, "/admin/api/games", days, askedFor(narrowed, offset));
  return (
    <>
      <Narrow narrowed={narrowed} onNarrow={onNarrow} games={history.answer?.now.games ?? null} />
      <Shown history={history} nothing={NO_GAMES}>
        {(answer) => children(answer, offset)}
      </Shown>
    </>
  );
}

export function Narrow({ narrowed, onNarrow, games }: { narrowed: Narrowed; onNarrow: (narrowed: Narrowed) => void; games: number | null }) {
  return (
    <div className="admin__narrow">
      {(Object.keys(CHOICES) as Array<keyof Narrowed>).map((what) => (
        <label key={what}>
          {CHOICES[what].name}
          <select value={narrowed[what]} onChange={({ target }) => onNarrow({ ...narrowed, [what]: target.value })}>
            {CHOICES[what].choices.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </label>
      ))}
      <p role="status">{games === null ? "" : many(games, "game")}</p>
    </div>
  );
}

/** Each kind in words, in this order; one the page doesn't know comes last, so that no number is lost. */
export const named = (counts: Counts, names: Record<string, string>): Bar[] => {
  const others = total(counts) - Object.keys(names).reduce((sum, kind) => sum + (counts[kind] ?? 0), 0);
  return [...Object.entries(names).map(([kind, name]) => ({ name, value: counts[kind] ?? 0 })), ...(others > 0 ? [{ name: "Not known", value: others }] : [])];
};
/** Groups that begin at these: "Under 2 min", "2 to 5 min", "10 min or more". */
const minuteGroups = (from: readonly number[]): string[] =>
  from.map((start, i) => {
    const [begin, end] = [start / 60, from[i + 1]];
    return i === 0 ? `Under ${end! / 60} min` : end === undefined ? `${begin} min or more` : `${begin} to ${end / 60} min`;
  });
const roundGroups = ROUNDS.map((start, i) => (ROUNDS[i + 1] === undefined ? `Round ${start} or later` : `Rounds ${start} to ${ROUNDS[i + 1]! - 1}`));
const grouped = (names: readonly string[], counts: number[]): Bar[] => parts(names.map((name, i) => ({ name, value: counts[i] ?? 0 })), counts.reduce((a, b) => a + b, 0));

export const WHY_LEFT: Record<string, string> = { left: "Left the game", disconnected: "Lost the connection", idle: "Didn’t play in time", kicked: "Voted out" };
export const WHY_UNSTARTED: Record<string, string> = { "nobody-came": "Nobody else came", "host-left": "The host left", "everyone-left": "The others left again" };
const REFUSED: Record<string, string> = { "game-started": "The game had already started", full: "The room was full", "not-found": "No room with that code", "too-many-guesses": "Too many wrong codes" };
const ENDINGS: Record<string, string> = { winner: "Someone won", "everyone-left": "Everyone left", lost: "Lost: nobody knows" };

const capital = (name: string): string => name[0]!.toUpperCase() + name.slice(1);
/** The characters by the colour each belongs to. */
const CHARACTERS = PLAYER_COLORS.map(({ name, value }, i) => ({ color: name, name: capital(TOKENS[i]!.name), dot: value }));

export function Games({ answer: { now, before, days: byDay, rooms, latest, since, today }, days, narrowed, offset }: { answer: GamesAnswer; days: number; narrowed: boolean; offset: number }) {
  const against = againstOf(since, today, days);
  const spans = spansOf(byDay, days, today, since, [(day) => day.won, (day) => day.games - day.won]);
  const share = (count: number, of = now.games) => `${percent(count, of)}%`;
  const opened = total(rooms.opened);
  const unstarted = total(rooms.unstarted);
  const picked = total(now.characters);
  const { average } = now;
  return (
    <div className="admin__view">
      <Card title="Games started">
        <p>
          <Change now={now.games} before={before.games} against={against} />
          {now.running > 0 && `. ${many(now.running, "is", "are")} not over yet.`}
        </p>
        <Facts
          facts={[
            { value: words(now.games), what: "Games" },
            { value: now.over > 0 ? share(now.won, now.over) : "–", what: "Had a winner" },
            { value: now.seconds === null ? "–" : lengthWords(now.seconds), what: "Average length" },
            { value: now.rounds === null ? "–" : words(now.rounds), what: "Average rounds" },
            { value: now.games > 0 ? share(now.withBots) : "–", what: "With bots" },
          ]}
        />
        {days > 1 && <TimeChart spans={spans} series={["Had a winner", "No winner, or not over yet"]} tall />}
      </Card>

      <h2 className="admin__part">Getting a game started</h2>
      {narrowed ? (
        <p className="admin__foot admin__wide12">Rooms that never became a game had no table to count, so they are shown only when all games are chosen.</p>
      ) : (
        <>
          <Card title="From a room to a game">
            <Facts
              facts={[
                { value: words(opened), what: "Rooms opened" },
                { value: opened > 0 ? share(opened - unstarted, opened) : "–", what: "Became a game, or still wait" },
                { value: words(unstarted), what: "Closed without a game" },
              ]}
            />
          </Card>
          <Card size={6} title="Why rooms don’t start" says="Rooms that closed before a game">
            <Bars bars={parts(named(rooms.unstarted, WHY_UNSTARTED), unstarted)} />
          </Card>
          <Card size={6} title="Couldn’t get in" says="Times someone tried to join and was refused">
            <Bars bars={parts(named(rooms.refused, REFUSED), total(rooms.refused))} />
          </Card>
        </>
      )}
      <Card size={6} title="The wait before a game" says={now.waited === null ? "From opening the room to the start" : `From opening the room to the start: ${lengthWords(now.waited)} on average`}>
        <Bars bars={grouped(minuteGroups(WAITS), now.waits)} />
      </Card>
      <Card size={6} title="People in a game" says="Bots not counted">
        <Bars bars={["1", "2", "3", "4", "5", "6"].map((people) => ({ name: people === "1" ? "1, with bots" : people, value: now.tables[people] ?? 0 }))} />
      </Card>

      <h2 className="admin__part">While they play</h2>
      <Card title="When games start" says={`Day and hour, in your own time (${zoneName(offset)})`}>
        <Heat hours={now.hours} />
      </Card>
      <Card size={6} title="Characters people pick" says="The bots’ are not counted">
        <Bars bars={parts(CHARACTERS.map(({ color, name, dot }) => ({ name, value: now.characters[color] ?? 0, color: dot })), picked)} />
      </Card>
      <div className="admin__column">
        <Card title="What happens in a game" says="On average, in games with a winner">
          {average === null ? (
            <p>No game with a winner in this time.</p>
          ) : (
            <Bars
              bars={([["Houses and hotels built", average.houses], ["Auctions", average.auctions], ["Times in jail", average.jail], ["Trades agreed", average.trades]] as const).map(([name, value]) => ({ name, value, says: value.toFixed(1) }))}
            />
          )}
        </Card>
        <Card title="How players talk" says="Part of the games that used it. What they say is never kept here.">
          <Bars
            bars={([["Written messages", now.talk.written], ["Live chat", now.talk.live], ["Voice messages", now.talk.voice]] as const).map(([name, value]) => ({ name, value, says: share(value, now.over) }))}
            most={now.over}
          />
        </Card>
      </div>
      <Card size={6} title="House rules rooms use" says="Part of the games with the rule on">
        <Bars bars={SWITCHES.map(({ key, short }) => ({ name: short, value: now.rules[key].games, says: share(now.rules[key].games) }))} most={now.games} />
      </Card>
      <Card size={6} title="How long games take" says="Games with a winner">
        <Bars bars={grouped(minuteGroups(LENGTHS), now.lengths)} />
      </Card>

      <h2 className="admin__part">How it ends</h2>
      <Card size={4} title="How games end" says="Whoever goes bankrupt has played to the end: that isn’t leaving">
        <Bars bars={parts(named(now.endings, ENDINGS), total(now.endings))} />
      </Card>
      <Card size={4} title="Why players leave early" says="Before the game was over for them">
        <Bars bars={parts(named(now.removals, WHY_LEFT), total(now.removals))} />
      </Card>
      <Card size={4} title="When players leave" says="The round they left in">
        <Bars bars={grouped(roundGroups, now.removalRounds)} />
      </Card>
      <Card title="Latest games" says="No names: they aren’t kept.">
        {latest.length === 0 ? (
          <p>None in this time.</p>
        ) : (
          <Table heads={["Started", "How it ended", "Players", "Room", "Rounds", "Length"]} rows={latest.map((game) => ({ key: `${game.startedAt}/${game.seconds}/${game.people}`, cells: latestCells(game) }))} />
        )}
      </Card>
      <p className="admin__foot admin__wide12">{[sinceWords(since, today, days), "Games on one screen aren’t counted: they never reach the server. Days begin at 00:00 UTC."].filter(Boolean).join(" ")}</p>
    </div>
  );
}

const WHEN = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** One of the latest games, in this browser's time. */
function latestCells({ startedAt, seconds, people, bots, public: open, rounds, ending, botWon }: LatestGame) {
  const end = ending === null ? "Not over yet" : ending === "winner" ? (botWon ? "A bot won" : "A person won") : ending === "lost" ? "Not known" : ENDINGS[ending]!;
  return [
    <span className="admin__one">{WHEN.format(startedAt)}</span>,
    <span className={ending === "winner" ? "admin__tag admin__tag--on" : "admin__tag"}>{end}</span>,
    `${many(people, "person", "people")}${bots > 0 ? `, ${many(bots, "bot")}` : ""}`,
    open ? "Public" : "Private",
    rounds === null ? "–" : words(rounds),
    seconds === null ? "–" : lengthWords(seconds),
  ];
}
