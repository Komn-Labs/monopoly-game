/** The results page of a game with computer players: the robot mark by their names, and why the game ended. */
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyAction, createGame, type GameState } from "@game/shared";
import type { GamePlaying } from "../game/gamePlaying.js";
import { LookOf } from "../themes/ThemeRoot.js";
import { ResultsScreen } from "./ResultsScreen.js";

const players = [
  { id: "a", name: "Ann", color: "#f00" },
  { id: "b", name: "Nimal", color: "#00f", bot: true as const },
  { id: "c", name: "Aiko", color: "#0f0", bot: true as const },
];
const declare = (state: GameState, id: string) => {
  const result = applyAction(state, id, { type: "declareBankruptcy" });
  if (!result.ok) throw new Error(result.reason);
  return result.state;
};
const page = (state: GameState) =>
  renderToStaticMarkup(
    <LookOf theme="city">
      <ResultsScreen game={{ state, view: state, log: [], celebrate: false, leaveGame() {}, playAgain() {} } as unknown as GamePlaying} onLookAtBoard={() => {}} />
    </LookOf>,
  );
const marks = (html: string) => html.match(/aria-label="Computer player"/g)?.length ?? 0;

describe("the results page with computer players", () => {
  it("marks the bots in the places and the money table, and says only bots were left", () => {
    // The only person goes out: the two bots are left, and the richer one wins.
    const html = page(declare(createGame({ players, seed: "results-bots" }), "a"));
    expect(html).toContain("Only computer players were left, so the richest wins.");
    expect(html).not.toContain("turn limit");
    // Each bot is marked in the places and in the table, and the winner once more in the title.
    expect(marks(html)).toBe(2 + 2 + 1);
    expect(html.indexOf("Ann")).toBeGreaterThan(-1);
  });

  it("marks nobody in a game without bots", () => {
    const plain = players.map(({ id, name, color }) => ({ id, name, color }));
    const html = page(declare(declare(createGame({ players: plain, seed: "results-plain" }), "a"), "b"));
    expect(marks(html)).toBe(0);
    expect(html).not.toContain("Only computer players");
  });
});

describe("the money table on a phone", () => {
  it("names each number as its column does: there the headings are not shown", () => {
    const plain = players.map(({ id, name, color }) => ({ id, name, color }));
    const html = page(declare(declare(createGame({ players: plain, seed: "results-plain" }), "a"), "b"));
    const table = html.slice(html.indexOf("<table"), html.indexOf("</table>"));
    const headings = [...table.matchAll(/<th scope="col"[^>]*>([^<]*)</g)].map((found) => found[1]);
    const labels = [...table.matchAll(/data-label="([^"]*)"/g)].map((found) => found[1]);
    expect(labels).toEqual(["Cash", "Properties", "Houses", "Hotels", "Total value"]);
    expect(headings.slice(1)).toEqual(labels);
  });
});

describe("the graph on a phone", () => {
  afterEach(() => void vi.unstubAllGlobals());
  const NAMES = ["Annabelle", "Bartholomew", "Cleopatra", "Dominique", "Evangeline", "Fitzgerald"];
  /** The page with six players, all but one out, on a screen where these media queries match. */
  const graph = (matching: (query: string) => boolean) => {
    vi.stubGlobal("window", { matchMedia: (query: string) => ({ matches: matching(query), addEventListener() {}, removeEventListener() {} }), innerWidth: 390 });
    const six = NAMES.map((name, i) => ({ id: `p${i}`, name, color: `#00${i}` }));
    let state = createGame({ players: six, seed: "results-six" });
    for (const { id } of six.slice(0, 5)) state = declare(state, id);
    const html = page(state);
    const svg = html.slice(html.indexOf('class="graph__plot"'));
    return { html, box: /viewBox="([^"]*)"/.exec(svg)?.[1], names: [...svg.matchAll(/class="graph__name"[^>]*>([^<]*)</g)].map((found) => found[1]) };
  };

  it("is drawn narrow on a phone held upright, wide and low on one held sideways", () => {
    expect(graph(() => false).box).toBe("0 0 720 300");
    expect(graph((query) => query.includes("max-width: 479px") || query === "(max-width: 700px)").box).toBe("0 0 340 260");
    expect(graph((query) => query === "(max-width: 700px)").box).toBe("0 0 560 240");
  });

  it("puts names on the lines in two rows at most there; the legend has everyone", () => {
    const wide = graph(() => false);
    const narrow = graph((query) => query.startsWith("(max-width"));
    expect(wide.names).toHaveLength(6);
    expect(narrow.names.length).toBeLessThan(6);
    expect(narrow.names).toContain("Fitzgerald");
    for (const name of NAMES) expect(narrow.html).toContain(`<span>${name}</span><strong>`);
  });
});
