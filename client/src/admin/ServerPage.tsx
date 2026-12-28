/** The admin page's Server: how full it is, lost connections, how fast it answers, problems, and what a new version changed. */
import { REPORT_REASONS } from "@game/shared";
import { ANSWERED_IN, BACK_AFTER, type LiveAnswer, type ProblemKind, type ServerAnswer, type Used, type VersionSums } from "../../../server/src/adminApi.js";
import { GAME_VERSION } from "../socket.js";
import { isClose, usedWords } from "./attention.js";
import { TimeChart } from "./Charts.js";
import { named } from "./GamesPage.js";
import { useHistory, type Asker } from "./live.js";
import { dayName, many, percent, spansOf, total, words } from "./numbers.js";
import { Bars, Card, Change, Figure, Table, parts, type Against, type Bar } from "./parts.js";
import { Shown, againstOf, sinceWords } from "./Period.js";

const NOTHING = "Nothing has been counted yet. The numbers begin with the first visitor.";

export function ServerPage({ asker, days, live }: { asker: Asker; days: number; live: LiveAnswer | null }) {
  const history = useHistory<ServerAnswer>(asker, "/admin/api/server", days);
  return (
    <div className="admin__view">
      {live && <Limits live={live} />}
      <Shown history={history} nothing={NOTHING}>
        {(answer) => <Server answer={answer} days={days} maxRooms={live?.maxRooms ?? null} />}
      </Shown>
    </div>
  );
}

/** What the server allows itself in a day. It says these numbers itself, so they are always its own. */
export function Limits({ live: { rooms, maxRooms, saved, counted } }: { live: LiveAnswer }) {
  const bar = (name: string, under: string, used: Used): Bar => ({ name, under, value: percent(used.now, used.most), says: `${usedWords(used)} (${percent(used.now, used.most)}%)`, bad: isClose(used) });
  return (
    <Card title="How close to the limits" says="Now, and since 00:00 UTC. A bar turns red at 80%.">
      <Bars
        most={100}
        bars={[
          bar("Rooms open now", "When all are, nobody can open another.", { now: rooms.length, most: maxRooms }),
          bar("Saved changes today", "To rooms and games. When all are used, games go on, but a restart can lose what changed.", saved),
          bar("Rows for statistics today", "When all are used, nothing more is counted for this dashboard until tomorrow.", counted),
        ]}
      />
    </Card>
  );
}

const PROBLEMS: Record<ProblemKind, { name: string; means: string }> = {
  stopped: { name: "Game stopped by an error", means: "The server couldn’t make its own move, so the game can’t go on" },
  failed: { name: "Request failed", means: "What a player asked for hit an error on the server" },
  crashed: { name: "Page crashed", means: "Someone online saw “Something went wrong”" },
  unsaved: { name: "Room not saved", means: "A restart would lose something of it, or did" },
  numbers: { name: "Numbers lost", means: "The stats database was slow, full or down. Counted once a day; no game noticed" },
};

/** Groups that begin at these: "Under 5 s", "5 to 15 s", "30 s or more". */
const groupNames = (from: readonly number[], unit: string, each = 1): string[] =>
  from.map((start, i) => {
    const [begin, end] = [start / each, from[i + 1]];
    return i === 0 ? `Under ${end! / each} ${unit}` : end === undefined ? `${begin} ${unit} or more` : `${begin} to ${end / each} ${unit}`;
  });
const byGroup = (names: string[]): Record<string, string> => Object.fromEntries(names.map((name, i) => [i, name]));
const BACK = { ...byGroup(groupNames(BACK_AFTER, "s", 1000)), gone: "Didn’t come back" };
const ANSWERED = byGroup(groupNames(ANSWERED_IN, "ms"));

/** The versions are hashes: a few letters tell them apart. */
const shortName = (version: string): string => version.slice(0, 7);

export function Server({ answer, days, maxRooms, running = GAME_VERSION }: { answer: ServerAnswer; days: number; maxRooms: number | null; running?: string }) {
  const { now, before, since, today, problems, versions, days: byDay } = answer;
  // These are counted by the day, not by the hour.
  const against: Against = againstOf(since, today, days) && (days === 1 ? "all of yesterday" : againstOf(since, today, days));
  const lost = ({ played, disconnected }: { played: number; disconnected: number }) => (played > 0 ? percent(disconnected, played) : null);
  const share = lost(now);
  const reports = total(now.reports);
  const spans = spansOf(byDay, days, today, since, [(day) => day.people], Math.max);
  return (
    <>
      <div className="admin__numbers admin__wide12">
        <Figure icon="people" name="Most people at once" value={words(now.people)}>
          <Change now={now.people} before={before.people} against={against} />
        </Figure>
        <Figure icon="live" name="Most rooms at once" value={words(now.rooms)}>
          {maxRooms === null ? "" : `There is room for ${maxRooms}`}
        </Figure>
        <Figure icon="server" name="Cut off" value={share === null ? "–" : `${share}%`}>
          {`${words(now.disconnected)} of ${many(now.played, "player")} lost the connection and were taken out`}
        </Figure>
        <Figure icon="flag" name="Player reports" value={words(reports)}>
          Read them in Discord
        </Figure>
      </div>
      <Card size={6} title="After a lost connection" says="How soon players were back in a game that went on. A page that is reloaded counts too.">
        <Bars bars={parts(named(now.back, BACK), total(now.back))} />
      </Card>
      <Card size={6} title="How fast the server answers" says="There and back, measured on every connected page about twice a minute">
        <Bars bars={parts(named(now.answers, ANSWERED), total(now.answers))} />
      </Card>
      <Card title="Problems" says="What went wrong by itself. Nothing here says who.">
        <Table
          heads={["Problem", "How often", "Last time"]}
          rows={(Object.keys(PROBLEMS) as ProblemKind[]).map((kind) => {
            const seen = problems[kind];
            return {
              key: kind,
              cells: [
                <>
                  {PROBLEMS[kind].name}
                  <small>{PROBLEMS[kind].means}</small>
                </>,
                <span className={seen ? "admin__tag admin__tag--bad" : "admin__tag"}>{seen ? words(seen.count) : 0}</span>,
                seen ? dayName(seen.last) : "–",
              ],
            };
          })}
        />
      </Card>
      <Card title="Before and after each new version" says="If a new version is worse, it shows here. A version changes with the rules of the game, not with every change to the page.">
        {versions.length === 0 ? (
          <p>No online game in this time.</p>
        ) : (
          <Table
            heads={["Version", "Games", "Had a winner", "Lost connection", "Problems"]}
            rows={versions.map((one) => ({ key: one.version, cells: versionCells(one, one.version === running, lost(one)) }))}
          />
        )}
      </Card>
      {days > 1 && (
        <Card size={8} title="The busiest moment of each day" says={["Most people at once.", sinceWords(since, today, days), `The most saved changes in a day: ${words(now.saved)}.`].filter(Boolean).join(" ")}>
          <TimeChart spans={spans} series={["Most people at once"]} tall />
        </Card>
      )}
      <Card size={days > 1 ? 4 : 12} title="What players report" says="Only the reason is counted, never who">
        {reports === 0 ? <p>No reports in this time.</p> : <Bars bars={parts(named(now.reports, REPORT_REASONS), reports)} />}
      </Card>
      <p className="admin__foot admin__wide12">Days begin at 00:00 UTC.</p>
    </>
  );
}

function versionCells({ version, first, games, over, won, problems }: VersionSums, running: boolean, lost: number | null) {
  return [
    <>
      <span className="admin__one">
        {shortName(version)} {running && <span className="admin__tag admin__tag--on">now</span>}
      </span>
      <small className="admin__one">{first === null ? "No games in this time" : `From ${dayName(first)}`}</small>
    </>,
    words(games),
    over > 0 ? `${percent(won, over)}%` : "–",
    lost === null ? "–" : `${lost}%`,
    problems > 0 ? <span className="admin__tag admin__tag--bad">{words(problems)}</span> : "0",
  ];
}
