/**
 * What stands out in the numbers of a period, in words, for the overview
 * (docs/ADMIN.md, section 7). Fixed rules, each with the fewest visits or games
 * it needs: with fewer it says nothing. Pure.
 */
import type { GamesAnswer, Share, VisitsAnswer } from "../../../server/src/adminApi.js";
import { SWITCHES } from "../screens/RoomSettings.js";
import { hourName, weekOf } from "./Charts.js";
import { WHY_UNSTARTED } from "./GamesPage.js";
import { percent, stepsOf, total } from "./numbers.js";

export interface Finding {
  title: string;
  says: string;
}

/** The fewest of each that a finding rests on. */
export const NEEDED = { visits: 50, games: 50, atOneHour: 5, left: 20, rooms: 20, eachWay: 10, wins: 10 } as const;

type Rule = (visits: VisitsAnswer["now"], games: GamesAnswer["now"], rooms: GamesAnswer["rooms"], days: number) => Finding | null;

const busiestTime: Rule = (_visits, { games, hours }, _rooms, days) => {
  if (days < 7 || games < NEEDED.games) return null;
  const all = weekOf(hours).flatMap(({ day, games: byHour }) => byHour.map((count, hour) => ({ day, hour, count })));
  const best = all.reduce((a, b) => (b.count > a.count ? b : a));
  if (best.count < NEEDED.atOneHour) return null;
  return { title: "Busiest time", says: `Most games start on ${best.day}s from ${hourName(best.hour)}, in your time. Good for a playtest, bad for a new version.` };
};

const friends: Rule = ({ page }) => {
  const visits = total(page);
  const invited = percent(page.invite ?? 0, visits);
  return visits < NEEDED.visits || invited < 20 ? null : { title: "Friends bring friends", says: `${invited}% of visits begin with an invite link.` };
};

const STOPS = ["of visitors never go into a room.", "of those who go into a room don’t play a game that day.", "of those who play don’t play a game to the end that day."] as const;
const whereTheyStop: Rule = ({ way }) => {
  const reached = stepsOf(way);
  const losses = STOPS.map((says, i) => ({ says, from: reached[i]!, part: percent(reached[i]! - reached[i + 1]!, reached[i]!) })).filter(({ from }) => from >= NEEDED.visits);
  if (losses.length === 0) return null;
  const worst = losses.reduce((a, b) => (b.part > a.part ? b : a));
  return { title: "Where people stop", says: `${worst.part}% ${worst.says}` };
};

const roomsThatDont: Rule = (_visits, _games, { opened, unstarted }) => {
  const [rooms, closed] = [total(opened), total(unstarted)];
  if (rooms < NEEDED.rooms || percent(closed, rooms) < 25) return null;
  const known = Object.keys(WHY_UNSTARTED).map((why) => ({ why, count: unstarted[why] ?? 0 }));
  const most = known.reduce((a, b) => (b.count > a.count ? b : a));
  const mostly = most.count * 2 > closed ? ` Mostly: ${WHY_UNSTARTED[most.why]!.toLowerCase()}.` : "";
  return { title: "Rooms without a game", says: `${percent(closed, rooms)}% of rooms close before a game begins.${mostly}` };
};

const leavingEarly: Rule = (_visits, { removalRounds }) => {
  const left = removalRounds.reduce((a, b) => a + b, 0);
  const early = percent(removalRounds[0] ?? 0, left);
  return left < NEEDED.left || early < 40 ? null : { title: "Leaving early", says: `${early}% of the players who leave a game do so in its first three rounds.` };
};

/** More than a quarter away from fair, and further than chance goes about once in twenty times. */
export const isUnfair = ({ won, fair }: Share): boolean => fair >= NEEDED.wins && Math.abs(won - fair) > Math.max(fair / 4, 2 * Math.sqrt(fair));

const bots: Rule = (_visits, { sides: { bots: share } }) =>
  !isUnfair(share) ? null : { title: share.won > share.fair ? "Bots win a lot" : "Bots win little", says: `Bots win ${percent(share.won, share.fair)}% of their fair share of games with people.` };

const goingFirst: Rule = (_visits, { seats: [first] }) =>
  !first || !isUnfair(first) ? null : { title: first.won > first.fair ? "Going first helps" : "Going first hurts", says: `Whoever begins wins ${percent(first.won, first.fair)}% of their fair share.` };

const longestRule: Rule = (_visits, { rules }) => {
  const differences = SWITCHES.flatMap(({ key, short }) => {
    const { on, off } = rules[key];
    if (on.games < NEEDED.eachWay || off.games < NEEDED.eachWay || on.seconds === null || off.seconds === null) return [];
    return [{ short, minutes: Math.round((on.seconds - off.seconds) / 60) }];
  });
  const biggest = differences.reduce<(typeof differences)[number] | null>((a, b) => (!a || Math.abs(b.minutes) > Math.abs(a.minutes) ? b : a), null);
  if (!biggest || Math.abs(biggest.minutes) < 5) return null;
  return { title: "A rule that changes the length", says: `Games with “${biggest.short}” take ${Math.abs(biggest.minutes)} minutes ${biggest.minutes > 0 ? "longer" : "less"} than those without.` };
};

const RULES: readonly Rule[] = [busiestTime, whereTheyStop, friends, roomsThatDont, leavingEarly, bots, goingFirst, longestRule];

/** The most the overview shows. */
export const MOST_FINDINGS = 6;

export const findingsOf = (visits: VisitsAnswer, games: GamesAnswer, days: number): Finding[] =>
  RULES.map((rule) => rule(visits.now, games.now, games.rooms, days)).filter((finding) => finding !== null).slice(0, MOST_FINDINGS);
