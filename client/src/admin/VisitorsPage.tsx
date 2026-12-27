/** The admin page's Visitors: how many come, on what and by what, and how far they get. */
import type { VisitsAnswer } from "../../../server/src/adminApi.js";
import { Ring, TimeChart } from "./Charts.js";
import { useHistory, type Asker } from "./live.js";
import { STEP_NAMES, devicesOf, many, percent, stepsOf, words } from "./numbers.js";
import { Bars, Card, Change, Steps, Table, parts, type Size } from "./parts.js";
import { NO_VISITS, Shown, sinceWords, visitNumbers } from "./Period.js";

/** The kinds that are counted, in words; the unknown one, and the owner's posts, only if there are any. */
const DEVICES = [["phone", "Phone"], ["computer", "Computer"], ["tablet", "Tablet"], ["unknown", "Not known"]] as const;
const kinds = (counts: Record<string, number>, names: ReadonlyArray<readonly [string, string]>) =>
  names.map(([kind, name]) => ({ kind, name, value: counts[kind] ?? 0 })).filter(({ kind, value }) => !["unknown", "post"].includes(kind) || value > 0);

export const VisitorsPage = ({ asker, days }: { asker: Asker; days: number }) => (
  <Shown history={useHistory<VisitsAnswer>(asker, "/admin/api/visits", days)} nothing={NO_VISITS}>
    {(answer) => <Visitors answer={answer} days={days} hour={new Date().getUTCHours()} />}
  </Shown>
);

export function Visitors({ answer, days, hour }: { answer: VisitsAnswer; days: number; hour: number }) {
  const { visits, compared, against, spans, before } = visitNumbers(answer, days, hour);
  const { now, since, today } = answer;
  const counted = spans.filter(({ values }) => values[0] !== null).length;
  return (
    <div className="admin__view">
      <Card title="Visits over time" says={days === 1 ? `${words(visits)} so far today, by the hour of the first visit (UTC)` : `${many(visits, "daily visit")} in all`}>
        <p>
          <Change {...compared} against={against} />
        </p>
        {counted > 0 && <TimeChart spans={spans} series={["Daily visits"]} before={before} when={days === 1 ? "Hours" : "Days"} tall />}
      </Card>
      <Devices answer={answer} size={4} />
      <Card size={4} title="Where visits come from" says="The first thing a visitor opened that day">
        <Bars bars={parts(kinds(now.page, [["home", "Home page"], ["invite", "Invite link"], ["post", "One of your posts"], ["unknown", "Not known"]]), visits)} most={visits} />
      </Card>
      <Card size={4} title="Website or app" says="Where they play">
        <Bars bars={parts(kinds(now.via, [["website", "Website"], ["android", "Android app"], ["iphone", "iPhone app"]]), visits)} most={visits} />
      </Card>
      <Card size={7} title="From a visit to a game" says="How many go on, and where the others stop">
        <Steps names={STEP_NAMES} reached={stepsOf(now.way)} losses />
      </Card>
      <Card size={5} title="By device" says="How far they come on each">
        <Table
          heads={["Device", "Visits", "In a room", "Played"]}
          rows={kinds(devicesOf(now.way), DEVICES).map(({ kind, name, value }) => {
            const [, joined, played] = stepsOf(now.way, kind);
            return { key: kind, cells: [name, words(value), `${percent(joined!, value)}%`, `${percent(played!, value)}%`] };
          })}
        />
      </Card>
      <p className="admin__foot admin__wide12">
        {[
          sinceWords(since, today, days),
          "Someone who comes on three days counts as three visits, and two people with the same browser on one network can count as one.",
          "Games on one screen aren’t counted: they never reach the server. Days begin at 00:00 UTC.",
        ].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}

export const Devices = ({ answer: { now }, size }: { answer: VisitsAnswer; size: Size }) => (
  <Card size={size} title="Devices" says="What visitors use">
    <Ring parts={kinds(devicesOf(now.way), DEVICES)} says="on a phone" />
  </Card>
);
