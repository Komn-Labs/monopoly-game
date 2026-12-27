/** The admin page's first page: what needs attention, how the period went, and what is open now. */
import type { Counts, GamesAnswer, LiveAnswer, LiveRoom, ServerAnswer, VisitsAnswer } from "../../../server/src/adminApi.js";
import { followLink } from "../route.js";
import { FINE, needsOf } from "./attention.js";
import { TimeChart, WorldMap } from "./Charts.js";
import { countryName } from "./countries.js";
import { findingsOf, type Finding } from "./findings.js";
import { Icon } from "./Icon.js";
import { lasted } from "./LivePage.js";
import { useHistory, type Asker } from "./live.js";
import { STEP_NAMES, countriesOf, lengthWords, many, percent, spansOf, stepsOf, words } from "./numbers.js";
import { ALL_GAMES, askedFor, offsetHere } from "./narrowed.js";
import { PAGES, pathOf, roomPathOf } from "./pages.js";
import { Bars, Card, Change, Figure, Steps, Table } from "./parts.js";
import { NO_GAMES, NO_VISITS, Shown, againstOf, sinceWords, visitNumbers } from "./Period.js";
import { Devices } from "./VisitorsPage.js";

export function OverviewPage({ asker, days, live }: { asker: Asker; days: number; live: LiveAnswer | null }) {
  const visits = useHistory<VisitsAnswer>(asker, "/admin/api/visits", days);
  const games = useHistory<GamesAnswer>(asker, "/admin/api/games", days, askedFor(ALL_GAMES, offsetHere()));
  // Today's reports, and yesterday's: whoever looks in the morning still sees last night's.
  const server = useHistory<ServerAnswer>(asker, "/admin/api/server", 1).answer;
  return (
    <div className="admin__view">
      {live && <Attention live={live} reports={server && added(server.now.reports, server.before.reports)} />}
      <Figures visits={visits.answer} games={games.answer} days={days} hour={new Date().getUTCHours()} />
      <Shown history={visits} nothing={NO_VISITS}>
        {(answer) => <VisitsPart answer={answer} days={days} hour={new Date().getUTCHours()} />}
      </Shown>
      <Shown history={games} nothing={NO_GAMES}>
        {(answer) => <GamesPart answer={answer} days={days} />}
      </Shown>
      {visits.answer?.since && games.answer?.since && <StandsOut findings={findingsOf(visits.answer, games.answer, days)} />}
      {live && <OpenRooms live={live} />}
    </div>
  );
}

const added = (a: Counts, b: Counts): Counts => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((kind) => [kind, (a[kind] ?? 0) + (b[kind] ?? 0)]));

export function Attention({ live, reports = null }: { live: LiveAnswer; reports?: Counts | null }) {
  const needs = needsOf(live, reports);
  return (
    <Card title="Needs attention">
      <ul className="admin__needs">
        {needs.map(({ icon, what, why, look, room }) => (
          <li key={what}>
            <span className="admin__disc admin__disc--bad">
              <Icon name={icon} />
            </span>
            <div>
              <strong>{what}</strong>
              <small>{why}</small>
            </div>
            {look && (
              <a className="admin__link" href={room ? roomPathOf(room) : pathOf(look)} aria-label={`Look at ${room ? `room ${room}` : PAGES[look].title}: ${what}`} onClick={(event) => followLink(event, room ? roomPathOf(room) : pathOf(look))}>
                Look
              </a>
            )}
          </li>
        ))}
        <li>
          <span className="admin__disc admin__disc--good">
            <Icon name="fine" />
          </span>
          <div>
            <strong>{needs.length > 0 ? "The rest is fine" : "All is fine"}</strong>
            <small>{FINE(live)}</small>
          </div>
        </li>
      </ul>
    </Card>
  );
}

/** Of the games that are over: one still being played has no winner yet. */
const winnerShare = ({ won, over }: GamesAnswer["now"]) => (over > 0 ? percent(won, over) : null);

/** The four numbers of the period, as far as they are here. */
export function Figures({ visits, games, days, hour }: { visits: VisitsAnswer | null; games: GamesAnswer | null; days: number; hour: number }) {
  const seen = visits?.since ? visitNumbers(visits, days, hour) : null;
  const played = games?.since ? games : null;
  const against = played && againstOf(played.since, played.today, days);
  const share = played && winnerShare(played.now);
  const length = played?.now.seconds ?? null;
  return (
    <div className="admin__numbers admin__wide12">
      <Figure icon="people" name="Daily visits" value={seen ? words(seen.visits) : "–"}>
        {seen && <Change {...seen.compared} against={seen.against} />}
      </Figure>
      <Figure icon="games" name="Games started" value={played ? words(played.now.games) : "–"}>
        {played && <Change now={played.now.games} before={played.before.games} against={against} />}
      </Figure>
      <Figure icon="flag" name="Had a winner" value={share === null ? "–" : `${share}%`}>
        {played && <Change now={share} before={winnerShare(played.before)} against={against} points />}
      </Figure>
      <Figure icon="clock" name="Average game" value={length === null ? "–" : lengthWords(length)}>
        {played && <Change now={length} before={played.before.seconds} against={against} plain />}
      </Figure>
    </div>
  );
}

/** What the visits say: also how many of them became players. */
export function VisitsPart({ answer, days, hour }: { answer: VisitsAnswer; days: number; hour: number }) {
  const { visits, spans, before } = visitNumbers(answer, days, hour);
  const { now, since, today } = answer;
  const most = countriesOf(now.country, {}).slice(0, 6);
  return (
    <>
      <Card size={8} title="Visits over time" says={days === 1 ? `${words(visits)} so far today, by the hour (UTC)` : `${many(visits, "daily visit")}. ${sinceWords(since, today, days) ?? ""}`}>
        <TimeChart spans={spans} series={["Daily visits"]} before={before} when={days === 1 ? "Hours" : "Days"} />
      </Card>
      <Card size={4} title="From a visit to a game" says="How many go on to the next step">
        <Steps names={STEP_NAMES} reached={stepsOf(now.way)} />
      </Card>
      <Card size={9} title="Visits by country" says="The places most visits come from">
        <div className="admin__places">
          <Bars bars={most.map((code) => ({ name: countryName(code), value: now.country[code]! }))} />
          <WorldMap visits={now.country} />
        </div>
      </Card>
      <Devices answer={answer} size={3} />
    </>
  );
}

export function GamesPart({ answer: { now, days: byDay, since, today }, days }: { answer: GamesAnswer; days: number }) {
  const spans = spansOf(byDay, days, today, since, [(day) => day.won, (day) => day.games - day.won]);
  const says = `${many(now.games, "game")} with ${many(now.people, "player")}${now.running > 0 ? `, ${words(now.running)} not over yet` : ""}. ${sinceWords(since, today, days) ?? ""}`;
  return (
    <Card title="Online games" says={says}>
      {days === 1 ? (
        <Bars bars={[{ name: "Had a winner", value: now.won }, { name: "Ended without one", value: now.over - now.won }, { name: "Not over yet", value: now.running }]} />
      ) : (
        <TimeChart spans={spans} series={["Had a winner", "No winner, or not over yet"]} />
      )}
    </Card>
  );
}

export const StandsOut = ({ findings }: { findings: Finding[] }) => (
  <Card title="What stands out" says="Found by fixed rules in the numbers of this time">
    {findings.length === 0 ? (
      <p>Nothing yet: there are too few visits and games, or none differs enough to name.</p>
    ) : (
      <dl className="admin__findings">
        {findings.map(({ title, says }) => (
          <div key={title}>
            <dt>{title}</dt>
            <dd>{says}</dd>
          </div>
        ))}
      </dl>
    )}
  </Card>
);

/** Whoever owns the most in a game, and their part of everything owned in it. */
export function leaderOf({ players }: LiveRoom): { name: string; share: number } | null {
  const worth = players.map(({ name, playing }) => ({ name, worth: playing && !playing.out ? playing.worth : 0 }));
  const all = worth.reduce((sum, one) => sum + one.worth, 0);
  const [first] = worth.sort((a, b) => b.worth - a.worth);
  return first && all > 0 ? { name: first.name, share: percent(first.worth, all) } : null;
}

export function OpenRooms({ live: { rooms, now } }: { live: LiveAnswer }) {
  if (rooms.length === 0) return <Card title="Open rooms"><p>None right now.</p></Card>;
  return (
    <Card title="Open rooms" says="Right now. The bar is the leader’s part of everything owned in the game.">
      <Table
        heads={["Room", "People here", "Round", "Open for", "Who leads"]}
        rows={rooms.map((room) => {
          const leader = room.game && leaderOf(room);
          return {
            key: room.code,
            cells: [
              <>
                {room.code}
                <small>{room.visibility === "public" ? "Public" : "Private"}</small>
              </>,
              `${room.players.filter(({ here }) => here).length} of ${room.players.length}`,
              !room.game ? "Waiting" : room.game.finished ? "Finished" : room.game.round,
              room.openedAt === null ? "Not known" : lasted(now - room.openedAt),
              leader ? <Bars bars={[{ name: leader.name, value: leader.share, says: `${leader.share}%` }]} most={100} /> : "",
            ],
          };
        })}
      />
    </Card>
  );
}
