/** What a shared link shows. That the built pages really have it: `npm run check:worker`. */
import { readFileSync } from "node:fs";
import { MAX_PLAYERS, MIN_PLAYERS } from "@game/shared";
import { describe, expect, it } from "vitest";
import { GAME_NAME } from "../name.js";
import { readJpeg, withComment } from "./jpeg.js";
import { readTags } from "./readTags.js";
import { PICTURE, PICTURE_SIZE, PICTURE_WORDS, PLACE, SITE, WORDS, previewTags, type Kind } from "./linkPreview.js";

const picture = readFileSync(PICTURE);
const file = (path: string): string => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const KINDS: Kind[] = ["home", "room"];
const titleIn = (tags: string): string | undefined => readTags(tags).get("og:title");

describe("the link preview", () => {
  it("has a picture with the game's name of today", () => {
    const drawn = JSON.parse(readJpeg(picture).comment ?? "{}") as unknown;
    expect(
      drawn,
      "The picture that a shared link shows (client/src/linkPreview/preview.jpg) has other words than the game now. " +
        "Did the name change? Run `npm run make:preview`, look at the new picture, and commit it.",
    ).toEqual(PICTURE_WORDS);
    expect(PICTURE_WORDS.name).toBe(GAME_NAME);
  });

  it("has a picture of the size it says, small enough for WhatsApp", () => {
    expect(readJpeg(picture)).toMatchObject(PICTURE_SIZE);
    expect(picture.length).toBeLessThan(300_000);
  });

  it("has the name from name.ts, never written out", () => {
    for (const kind of KINDS) expect(WORDS[kind].title).toContain(GAME_NAME);
    for (const path of ["index.html", "src/linkPreview/linkPreview.ts"]) {
      expect(file(path), `${path} has the name written out: use GAME_NAME, or it stays behind when the name changes`).not.toContain(GAME_NAME);
    }
  });

  it("fits where it is shown, and says how many can play", () => {
    const players = `${MIN_PLAYERS} to ${MAX_PLAYERS} players`;
    expect(PICTURE_WORDS.facts).toContain(players);
    for (const { title, description } of KINDS.map((kind) => WORDS[kind])) {
      expect(title.length).toBeLessThanOrEqual(60);
      expect(description.length).toBeLessThanOrEqual(155);
      expect(description).toContain(players);
    }
  });

  it("names the address the game is at", () => {
    expect(file(".env.app")).toContain(`VITE_APP_SERVER=${SITE}\n`);
    expect(previewTags("home", picture)).toContain(`<meta property="og:url" content="${SITE}/" />`);
    expect(previewTags("home", picture)).toContain(`<meta property="og:image" content="${SITE}/preview.jpg?v=`);
  });

  it("is an invitation for a room link", () => {
    expect(titleIn(previewTags("room", picture))).toBe(`Come and play ${GAME_NAME} with me`);
    expect(titleIn(previewTags("home", picture))).toBe(WORDS.home.title);
  });

  it("gives a new picture a new address, so that nobody is shown the old one", () => {
    const address = (of: Uint8Array): string => /og:image" content="([^"]+)/.exec(previewTags("home", of))![1]!;
    expect(address(withComment(picture, "another"))).not.toBe(address(picture));
  });

  it("has its place in the page", () => {
    expect(file("index.html").split(PLACE)).toHaveLength(2);
  });
});
