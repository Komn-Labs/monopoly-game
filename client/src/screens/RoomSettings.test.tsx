/** The host's house rules: what each control sends, and the steppers that don't wait for the server. */
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STARTING_CASH_CHOICES, THEMES, type GameSettings, type Room } from "@game/shared";
import { TOKENS } from "../board/PlayerToken.js";
import { RoomSettings, SWITCHES, roomSizes } from "./RoomSettings.js";
import { Stepper, StepperView } from "./Stepper.js";
import { THEME_PICTURES, playerPicture } from "./lobbyArt.js";

type Found = ReactElement<{ children?: unknown; onChange?: (event: unknown) => void; onPick?: (value: number) => void; choices?: readonly number[] }>;

/** Every element in a tree, without running its components, to call their handlers. */
function elements(node: unknown): Found[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (typeof node !== "object" || node === null || !("props" in node)) return [];
  const element = node as Found;
  return [element, ...elements(element.props.children)];
}

const room = {
  code: "ABCD",
  hostId: "a",
  maxPlayers: 4,
  settings: { startingCash: 1500, auctions: true, doubleRentOnFullSet: true, holidayPot: false, collectRentInJail: true, themeId: "general" },
  away: [],
  seats: ["a", "b", "c"].map((id) => ({ id, name: id, color: "" })),
} as unknown as Room;

describe("the host's house rules", () => {
  it("send each change on its own", () => {
    const changes: Partial<GameSettings>[] = [];
    const found = elements(RoomSettings({ room, canChange: true, onChange: async (change) => void changes.push(change) }));
    const [cash, size] = found.filter((e) => e.type === Stepper);
    cash!.props.onPick!(2000);
    size!.props.onPick!(5);
    for (const input of found.filter((e) => e.type === "input")) input.props.onChange!({ target: { checked: false } });
    expect(changes).toEqual([{ startingCash: 2000 }, { maxPlayers: 5 }, ...SWITCHES.map(({ key }) => ({ [key]: false }))]);
    expect(cash!.props.choices).toEqual(STARTING_CASH_CHOICES);
  });

  it("offer no size below the seats taken", () => {
    expect(roomSizes(1)).toEqual([2, 3, 4, 5, 6]);
    expect(roomSizes(3)).toEqual([3, 4, 5, 6]);
    expect(roomSizes(6)).toEqual([6]);
  });
});

describe("a stepper", () => {
  const draw = (value: number) => renderToStaticMarkup(<Stepper label="Players" choices={[2, 3, 4]} value={value} onPick={async () => {}} />);
  /** [less, more]: whether each can be pressed. */
  const open = (html: string) => [...html.matchAll(/<button([^>]*)>/g)].map(([, attrs]) => !/disabled/.test(attrs!));

  it("stops at each end", () => {
    expect(open(draw(2))).toEqual([false, true]);
    expect(open(draw(3))).toEqual([true, true]);
    expect(open(draw(4))).toEqual([true, false]);
  });

  it("names its buttons by what they change", () => {
    const html = renderToStaticMarkup(<StepperView label="Starting cash" text="$1,500" less={() => {}} more={null} />);
    expect(html).toContain('aria-label="Starting cash: less"');
    expect(html).toContain("<output>$1,500</output>");
  });
});

describe("the lobby's pictures", () => {
  it("has a figure for every piece and a picture of every theme", () => {
    const figures = TOKENS.map(({ name }) => playerPicture(name));
    expect(new Set(figures).size).toBe(TOKENS.length);
    for (const { id } of THEMES) expect(THEME_PICTURES[id]).toBeTruthy();
  });
});
