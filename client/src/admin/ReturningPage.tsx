/** The admin page's Coming back: of the players who said that we may count them, how many are new, and how many play again after 1, 7 and 30 days. */
import { POST_PLACES, type Again, type ReturningAnswer } from "../../../server/src/adminApi.js";
import { TimeChart } from "./Charts.js";
import { useHistory, type Asker } from "./live.js";
import { dayBefore, dayName, many, percent, spansOf, words } from "./numbers.js";
import { Bars, Card, Change, Figure, Table } from "./parts.js";
import { Shown, againstOf, sinceWords } from "./Period.js";

export const NO_PLAYERS = "Nobody has been counted yet. Players are asked before their first online game, and only those who say yes are counted here.";
/** Fewer than this many players: a share of them says little. */
export const FEW_PLAYERS = 30;

export const ReturningPage = ({ asker, days }: { asker: Asker; days: number }) => (
  <Shown history={useHistory<ReturningAnswer>(asker, "/admin/api/returning", days)} nothing={NO_PLAYERS}>
    {(answer) => <Returning answer={answer} days={days} />}
  </Shown>
);

type Due = Again["day1"];

/** "40%", with how many that is; "Not yet" while the day isn't over for anyone. */
const share = ({ due, back }: Due) =>
  due === 0 ? (
    "Not yet"
  ) : (
    <>
      {`${percent(back, due)}%`}
      <small>{`${words(back)} of ${words(due)}`}</small>
    </>
  );
const shares = ({ day1, day7, day30 }: Again) => [share(day1), share(day7), share(day30)];

export function Returning({ answer, days }: { answer: ReturningAnswer; days: number }) {
  const { today, since, active, played, all, weeks, links } = answer;
  const from = spansOf(answer.days, days, today, since, [(day) => day.back, (day) => day.fresh]);
  const first = dayBefore(today, days - 1);
  const inPeriod = answer.days.filter(({ day }) => day >= first);
  const [fresh, back] = [sum(inPeriod.map((day) => day.fresh)), sum(inPeriod.map((day) => day.back))];
  const earlier = answer.days.filter(({ day }) => day < first);
  const against = againstOf(since, today, days);
  // Both are counted once a day; but two with the same browser on one network are one visitor, so it can come out over 100.
  const said = Math.min(100, percent(fresh + back, played));
  const afterwards = (what: Due) => (what.due === 0 ? "Not over yet for anyone" : `${words(what.back)} of ${many(what.due, "new player")}`);
  return (
    <div className="admin__view">
      <Card title="Only players who said yes are counted">
        <p>
          Before their first online game, players are asked whether we may count them when they come back.{" "}
          {played > 0 ? (
            <>
              In this time about <b className="admin__strong">{`${said}%`}</b> of those who played had said yes,
            </>
          ) : (
            "Nobody has played in this time,"
          )}{" "}
          so the real numbers of players are higher. The shares show how those who said yes behave; the others may differ.
        </p>
      </Card>
      <div className="admin__numbers admin__wide12">
        <Figure icon="people" name="Different players" value={words(active)}>
          {days === 1 ? "Today" : "In this time, each once"}
        </Figure>
        <Figure icon="back" name="Back the next day" value={all.day1.due === 0 ? "–" : `${percent(all.day1.back, all.day1.due)}%`}>
          {afterwards(all.day1)}
        </Figure>
        <Figure icon="back" name="Back on day 7" value={all.day7.due === 0 ? "–" : `${percent(all.day7.back, all.day7.due)}%`}>
          {afterwards(all.day7)}
        </Figure>
        <Figure icon="back" name="Back on day 30" value={all.day30.due === 0 ? "–" : `${percent(all.day30.back, all.day30.due)}%`}>
          {afterwards(all.day30)}
        </Figure>
      </div>
      <Card title="New and returning players" says={`${words(fresh)} new, and ${words(back)} who had played on a day before, each counted once a day. ${sinceWords(since, today, days) ?? ""}`}>
        <p>
          {"New players: "}
          {days === 1 ? `${words(fresh)} so far today` : <Change now={fresh} before={sum(earlier.map((day) => day.fresh))} against={against} />}
        </p>
        {days === 1 ? <Bars bars={[{ name: "Returning", value: back }, { name: "New", value: fresh }]} /> : <TimeChart spans={from} series={["Returning", "New"]} />}
      </Card>
      <Card size={6} title="Week by week" says="Of the players whose first game was in that week, how many played again on exactly that day after it">
        {weeks.length === 0 ? (
          <p>Nobody new in the last weeks.</p>
        ) : (
          <Table heads={["Week from", "New", "Day 1", "Day 7", "Day 30"]} rows={weeks.map((week) => ({ key: week.week, cells: [dayName(week.week), words(week.players), ...shares(week)] }))} />
        )}
      </Card>
      <Card size={6} title="Which posts bring players who stay" says="By the link they came by on their first day">
        <Table
          heads={["Where", "Players", "Day 1", "Day 7", "Day 30"]}
          rows={links.map(({ link, ...again }) => ({
            key: link?.code ?? "",
            cells: [
              link ? (
                <span className="admin__where">
                  {`${link.name}, post ${link.post}`}
                  <small>{POST_PLACES[link.place].name}</small>
                </span>
              ) : (
                "None of your posts"
              ),
              words(again.players),
              ...shares(again),
            ],
          }))}
        />
      </Card>
      <p className="admin__foot admin__wide12">
        {`“Not yet” means that day isn’t over for any of them. The shares are of everyone whose first game was in the last 13 months, whatever time is picked above; then a player is forgotten.${
          all.players < FEW_PLAYERS ? ` They rest on ${many(all.players, "player")} so far: read them as a hint.` : " With few players in a row, read its shares as a hint."
        } Days begin at 00:00 UTC.`}
      </p>
    </div>
  );
}

const sum = (numbers: number[]) => numbers.reduce((a, b) => a + b, 0);
