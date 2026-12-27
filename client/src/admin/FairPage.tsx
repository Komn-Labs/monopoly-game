/** The admin page's Fair play: wins beside a fair share, and what a house rule does. */
import type { ColorGroup } from "@game/shared";
import type { GamesAnswer } from "../../../server/src/adminApi.js";
import { GROUP_NAMES } from "../dialogs/manageInfo.js";
import { SWITCHES } from "../screens/RoomSettings.js";
import { SET_COLORS } from "../themes/city/colors.js";
import { OfGames, type GamesPageProps } from "./GamesPage.js";
import { lengthWords, many } from "./numbers.js";
import { Bars, Card, FairBars, Table } from "./parts.js";

/** Fewer than this say nothing: games with a rule on or off, or wins that would be fair. */
export const TOO_FEW = 10;
/** Below this many games the page warns that differences can be chance. */
export const FEW_GAMES = 100;

const PLACES = ["First", "Second", "Third", "Fourth", "Fifth", "Sixth"] as const;

export const FairPage = (props: GamesPageProps) => <OfGames {...props}>{({ now }) => <Fair now={now} />}</OfGames>;

export function Fair({ now }: { now: GamesAnswer["now"] }) {
  const { sides, seats, rules, sets, won } = now;
  const places = seats.map((share, i) => ({ name: PLACES[i]!, share })).filter(({ share }) => share.fair >= TOO_FEW);
  const mixed = sides.people.fair + sides.bots.fair;
  const length = ({ games, seconds }: { games: number; seconds: number | null }) => (games < TOO_FEW || seconds === null ? "too few" : lengthWords(seconds));
  return (
    <div className="admin__view">
      <Card size={6} title="Do bots win too often?" says={`Wins beside a fair share, in ${many(Math.round(mixed), "game")} with both that had a winner`}>
        {mixed < TOO_FEW ? <p>Too few games in this time.</p> : <FairBars sides={[{ name: "People", share: sides.people }, { name: "Bots", share: sides.bots }]} />}
      </Card>
      <Card size={6} title="Does going first help?" says="Wins beside a fair share, by place in the turn order. Places with too few games are left out.">
        {places.length === 0 ? <p>Too few games in this time.</p> : <FairBars sides={places} />}
      </Card>
      <Card size={6} title="What a rule does to the length" says={`Average length of games with a winner. “Too few” is under ${TOO_FEW} games.`}>
        <Table heads={["House rule", "On", "Off"]} rows={SWITCHES.map(({ key, short }) => ({ key, cells: [short, length(rules[key].on), length(rules[key].off)] }))} />
      </Card>
      <Card size={6} title="Sets the winners had" says="The whole colour set that earned the winner the most rent">
        <Bars bars={(Object.keys(GROUP_NAMES) as ColorGroup[]).map((group) => ({ name: GROUP_NAMES[group], value: sets[group] ?? 0, color: SET_COLORS[group] }))} />
      </Card>
      <p className="admin__foot admin__wide12">
        {`${many(won, "game")} with a winner in this time. ${won < FEW_GAMES ? "That is few: differences here can be chance. Pick a longer time." : "Small differences can still be chance."}`} A fair share is the same chance for
        everyone at the table: in a game of four, each has a quarter of a win.
      </p>
    </div>
  );
}
