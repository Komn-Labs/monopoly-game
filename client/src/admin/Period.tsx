/** What every page of numbers says the same way: what it is compared with, and why there is nothing to see. */
import type { ReactNode } from "react";
import type { VisitsAnswer } from "../../../server/src/adminApi.js";
import { comparable, dayBefore, dayName, hoursOf, spansOf, total, untilHour, type Span } from "./numbers.js";
import type { Against } from "./parts.js";
import type { History, Refusal } from "./live.js";

const WHY: Partial<Record<Refusal, string>> = {
  "no-stats": "The stats database is missing or doesn’t answer, so there are no numbers of the past. Live still works.",
  unreachable: "The server can’t be reached. This page tries again by itself in a few minutes.",
};

/** The numbers once they are here (`since` null: there are none yet); until then, or if they can't come, what is going on. */
export function Shown<Answer extends object>({ history: { answer, problem }, nothing, children }: { history: History<Answer>; nothing?: string; children: (answer: Answer) => ReactNode }) {
  if (!answer) return <p className={problem ? "admin__card admin__none admin__problem" : "admin__card admin__none"} role="status">{problem ? WHY[problem] : "Adding up the numbers…"}</p>;
  if ("since" in answer && answer.since === null) return <p className="admin__card admin__none">{nothing}</p>;
  return (
    <>
      {problem && <p className="admin__card admin__none admin__problem">{`${WHY[problem]} These are the numbers from before that.`}</p>}
      {children(answer)}
    </>
  );
}

export const NO_VISITS = "No visitor has been counted yet. The numbers begin with the first one.";
export const NO_GAMES = "No online game has been recorded yet. The numbers begin with the first one.";

/** "the 30 days before"; null when they weren't all counted. */
export const againstOf = (since: string | null, today: string, days: number): Against =>
  !comparable(since, today, days) ? null : days === 1 ? "yesterday until this time" : days === 365 ? "the year before" : `the ${days} days before`;

/** "Counted since 3 Jan": said when the period began before the counting did. */
export const sinceWords = (since: string | null, today: string, days: number): string | null =>
  since !== null && since > dayBefore(today, days - 1) ? `Counted since ${dayName(since)}.` : null;

export interface VisitNumbers {
  visits: number;
  /** To compare: today only up to the last full hour. */
  compared: { now: number; before: number };
  against: Against;
  spans: Span[];
  /** What the line in the chart is; null: there is none. */
  before: string | null;
}

/** The visits of the period, and in the chart its days, or today's hours. `hour`: now, in UTC. */
export function visitNumbers({ today, since, days, now, before }: VisitsAnswer, period: number, hour: number): VisitNumbers {
  const [visits, earlier] = [total(now.country), total(before.country)];
  const against = againstOf(since, today, period);
  if (period === 1) {
    return {
      visits,
      compared: { now: untilHour(now.hour, hour), before: untilHour(before.hour, hour) },
      against: against && "yesterday, both until the last full hour",
      spans: hoursOf(now.hour, against ? before.hour : null, hour),
      before: against && "Yesterday",
    };
  }
  const spans = spansOf(days, period, today, since, [(day) => day.visits]);
  const known = spans.some((span) => span.before !== null);
  return { visits, compared: { now: visits, before: earlier }, against, spans, before: known ? (period === 365 ? "The year before" : `The ${period} days before`) : null };
}
