/** Bots in the waiting room (12.6): the robot mark, "Add bot" for the host only, and a way to remove a bot. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Room } from "@game/shared";
import { LOOKS } from "../themes/ThemeRoot.js";
import { Stage, seatNote } from "./Stage.js";

const room = {
  code: "ABCD",
  visibility: "public",
  maxPlayers: 4,
  hostId: "a",
  away: [],
  botRunner: "a",
  settings: {},
  started: false,
  seats: [
    { id: "a", name: "Ana", color: "#e53935" },
    { id: "n", name: "Nimal", color: "#1e88e5", bot: true },
  ],
} as unknown as Room;

const draw = (props: Partial<Parameters<typeof Stage>[0]> = {}) =>
  renderToStaticMarkup(<Stage room={room} me="a" look={LOOKS.city} {...props} />);
const count = (html: string, text: string) => html.split(text).length - 1;

describe("a bot's seat", () => {
  it("says it is a computer player, with the robot beside the name (and only a bot has one)", () => {
    expect(seatNote(room, "n", "a")).toEqual({ text: "Computer player", icon: "joined" });
    expect(seatNote(room, "a", "a")).toEqual({ text: "You · Host", icon: "crown" });
    const html = draw();
    expect(count(html, 'aria-label="Computer player"')).toBe(1);
    expect(html).toContain("Nimal");
  });

  it("is never shown as away, even if the room says so", () => {
    expect(seatNote({ ...room, away: ["n"] } as Room, "n", "a").icon).toBe("joined");
  });

  it("offers the host 'Add bot' on an open seat and 'Remove' on a bot, and nobody else", () => {
    const host = draw({ onAddBot: () => {}, onRemoveBot: () => {} });
    expect(host).toContain("Add bot");
    expect(host).toContain('aria-label="Remove Nimal"');
    const guest = draw({ me: "b" as never });
    expect(guest).not.toContain("Add bot");
    expect(guest).not.toContain("Remove Nimal");
    // A full room has no open seat to add to.
    const full = renderToStaticMarkup(
      <Stage room={{ ...room, maxPlayers: 2 } as Room} me="a" look={LOOKS.city} onAddBot={() => {}} onRemoveBot={() => {}} />,
    );
    expect(full).not.toContain("Add bot");
  });
});
