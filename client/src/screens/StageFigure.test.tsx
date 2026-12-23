/** The waiting room's pieces (11.10): each stands on a stand in its colour and does something now and then. */
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { THEMES, type Room } from "@game/shared";
import { TOKENS } from "../board/PlayerToken.js";
import { IDLE_MOTIONS, MOTIONS, ROWS } from "../dog/motions.js";
import { LOOKS } from "../themes/ThemeRoot.js";
import { standPicture } from "./lobbyArt.js";
import { seatNote } from "./Stage.js";
import { StageFigure, framesOf } from "./StageFigure.js";
import { IDLE_MOTIONS as VAULTOR_IDLES } from "../vaultor/cast.js";

describe("a piece on its stand", () => {
  it("has a stand of its own for every piece, and every theme has its room pictures", () => {
    expect(new Set(TOKENS.map(({ name }) => standPicture(name))).size).toBe(TOKENS.length);
    for (const { id } of THEMES) {
      const { board, picture, button } = LOOKS[id].room;
      expect(new Set([board, picture, button]).size).toBe(3);
    }
  });

  it("the dog and the cat sit still on the last frame of sitting down, and play each idle motion's own row", () => {
    const dog = LOOKS.city.motions("dog");
    const still = framesOf(null, dog);
    expect(still).toMatchObject({ rows: ROWS, row: MOTIONS.sit.row, frames: MOTIONS.sit.frames, still: MOTIONS.sit.frames - 1 });
    for (const motion of IDLE_MOTIONS) {
      const strip = MOTIONS[motion];
      expect(framesOf(motion, dog)).toMatchObject({ row: strip.row, frames: strip.frames, ms: strip.frames * strip.frameMs, times: 1 });
    }
  });

  it("any other piece stands on its first frame and plays its 8 frames, twice over", () => {
    expect(framesOf(null, undefined)).toMatchObject({ rows: 1, row: 0, frames: 8, still: 0 });
    expect(framesOf("frames", undefined).times).toBe(2);
  });

  it("Vaultor stands facing us on the first frame of his idle sheet, and plays each of his idle motions' 16 frames", () => {
    const vaultor = LOOKS.city.motions("vaultor");
    expect(framesOf(null, vaultor)).toMatchObject({ columns: 16, rows: 4, row: 0, frames: 1, still: 0 });
    VAULTOR_IDLES.forEach((motion, row) => expect(framesOf(motion, vaultor)).toMatchObject({ columns: 16, row, frames: 16, times: 1 }));
  });

  it("Vesper breathes on and on while she does nothing else, and plays each of her five idle motions' 40 frames once", () => {
    const vesper = LOOKS.city.motions("vesper");
    expect(framesOf(null, vesper)).toMatchObject({ columns: 40, rows: 6, row: 5, frames: 40, ms: 3200, times: "infinite" });
    // With reduced motion she stands still.
    expect(framesOf(null, vesper, true)).toMatchObject({ row: 0, frames: 1 });
    expect(framesOf("royalBow", vesper)).toMatchObject({ columns: 40, row: 2, frames: 40, ms: 1600, times: 1 });
    // Not one of hers: she breathes.
    expect(framesOf("wave", vesper)).toMatchObject({ row: 5, frames: 40 });
    // Vaultor has no breathing: he stands still.
    expect(framesOf(null, LOOKS.city.motions("vaultor"))).toMatchObject({ row: 0, frames: 1 });
  });

  it("is drawn from the theme's own pieces: the dog's sheet of motions, the car's strip", () => {
    const look = LOOKS.city;
    const dog = renderToStaticMarkup(<StageFigure piece="dog" look={look} />);
    expect(dog).toContain(standPicture("dog"));
    expect(dog).toContain((look.motions("dog") as { sheet: string }).sheet);
    expect(dog).toContain('aria-label="The dog"');
    expect(dog).toContain('data-motion="still"');
    const car = renderToStaticMarkup(<StageFigure piece="car" look={look} />);
    expect(car).toContain(look.figure("car"));
    expect(car).toContain("--size:800% 100%");
    const vaultor = renderToStaticMarkup(<StageFigure piece="vaultor" look={look} />);
    const motions = look.motions("vaultor");
    expect(motions?.kind === "fourWays" && vaultor.includes(motions.idle)).toBe(true);
    expect(vaultor).toContain('aria-label="Vaultor"');
    expect(vaultor).toContain("--size:1600% 400%");
    expect(vaultor).toContain("stage-figure--heavy");
    const vesper = renderToStaticMarkup(<StageFigure piece="vesper" look={look} />);
    expect(vesper).toContain('aria-label="Vesper"');
    expect(vesper).toContain("--size:4000% 600%");
    expect(vesper).toContain('data-motion="breathe"');
    expect(vesper).toContain("stage-figure__frames--playing");
    expect(dog).not.toContain("stage-figure__frames--playing");
    expect(vesper).not.toContain("stage-figure--heavy");
  });
});

describe("what a seat says under the name", () => {
  const room = { hostId: "a", away: ["c"], seats: [] } as unknown as Room;

  it("you, the host, joined, or a lost connection", () => {
    expect(seatNote(room, "a", "a")).toEqual({ text: "You · Host", icon: "crown" });
    expect(seatNote(room, "a", "b")).toEqual({ text: "Host", icon: "crown" });
    expect(seatNote(room, "b", "b")).toEqual({ text: "You", icon: "joined" });
    expect(seatNote(room, "b", "a")).toEqual({ text: "Joined", icon: "joined" });
    expect(seatNote(room, "c", "a")).toEqual({ text: "Connection lost", icon: "away" });
    expect(seatNote({ ...room, away: ["a"] }, "a", null)).toEqual({ text: "Host · connection lost", icon: "away" });
  });
});
